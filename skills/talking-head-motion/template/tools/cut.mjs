// 剪口播：按 src/takes.js 里留下来的句子，把原始素材剪成 public/ 下的口播，同时写好句子时间轴（src/sentences.js）。
// 做的事：去掉不要的句子、把句子之间的停顿收到设定的长度、（有的话）换成另外录的声音、（要的话）整体加速、统一响度。
//
// 用法：
//   node tools/cut.mjs            # npm run cut
//   node tools/cut.mjs --dry      # 只算不剪：看看会剪成多长、哪些刀口要留意
// 设置在 src/config.js 的 cut 里：pause（气口松紧）、speed（加速）、loudness（响度）。
//
// 几条做法（都是踩过坑定下来的）：
//   · 下刀的位置来自量出来的停顿，落在两句话之间的安静处；非切在连着说的话中间不可时，找附近最安静的那一刻，并在报告里提醒去听。
//   · 句首、句尾多出来的口头语（「然后」「那么」）：在 takes.js 那一句加 cutTail: '然后' / cutHead: '那么'，刀口自动落在那个词前后最安静的地方，不用改 from / to。
//   · 每一刀对齐到整帧；声音单独处理、只编码一次（每段各编一次再拼，接缝处会有几十毫秒的空档，听着像卡了一下）。
//   · 不降噪、不调色。
import {execFileSync} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {durationOf, envelope, hasFfmpeg, loadPcm, r2, run, vad, valleyNear} from './speech.mjs';
import {writeSentences} from './write-sentences.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const has = (k) => process.argv.includes(`--${k}`);
const die = (msg) => { console.error(msg); process.exit(1); };
const load = async (f) => import(pathToFileURL(path.join(root, f)).href + `?t=${Date.now()}`);
const {CONFIG} = await load('src/config.js');
const takesMod = await load('src/takes.js');
const {CLIPS, TAKES, RAW_JOINED, RAW_WORDS} = takesMod;
const RAW_AOFF = takesMod.RAW_AOFF || {};
// 这一句在外录里的偏移：逐句对齐过就用逐句的，否则用整条的
const aoffOf = (t) => (RAW_AOFF[t.id] !== undefined ? RAW_AOFF[t.id] : CLIPS[t.clip].audio ? CLIPS[t.clip].audio.offset : 0);
const C = {pause: 'tight', speed: 1, loudness: -14, ...(CONFIG.cut || {})};
const FPS = CONFIG.fps || 30;
const rawDir = path.join(root, 'raw');

// ---------- 检查清单有没有被改坏 ----------
if (!hasFfmpeg()) die('没有 ffmpeg / ffprobe。先装 ffmpeg（macOS：brew install ffmpeg）');
if (!TAKES.length) die('src/takes.js 还是空的。先把原始口播放进 raw/，跑 npm run raw');
const PAUSES = {tight: {lead: 0.15, tail: 0.2}, loose: {lead: 0.35, tail: 0.45}, keep: {lead: 0.35, tail: 0.45, max: 1.5}};
if (!PAUSES[C.pause]) die(`config.js 的 cut.pause 写的是 '${C.pause}'，只能是 'tight'（约 0.35 秒）/ 'loose'（约 0.8 秒）/ 'keep'（原样）`);
if (typeof C.speed !== 'number' || C.speed < 1 || C.speed > 1.5) die(`config.js 的 cut.speed 写的是 ${JSON.stringify(C.speed)}，要写 1 到 1.5 之间的数字（1 = 不加速）`);
TAKES.forEach((t, i) => {
  const where = `src/takes.js 的 ${t && t.id ? t.id : `第 ${i + 1} 行`}`;
  if (!t || !/^R\d+$/.test(t.id || '') || typeof t.from !== 'number' || typeof t.to !== 'number' || !CLIPS[t.clip]) die(`${where} 被改坏了（id / clip / from / to 不能动）。恢复不了就重跑 npm run raw -- --force`);
  if (typeof t.keep !== 'boolean') die(`${where} 的 keep 要写 true 或 false，现在是 ${JSON.stringify(t.keep)}`);
  const prev = TAKES[i - 1];
  if (prev && (prev.clip > t.clip || (prev.clip === t.clip && prev.to > t.from + 0.011))) die(`${where} 的顺序不对。不要调换行的顺序、不要增删行；恢复不了就重跑 npm run raw -- --force`);
});
CLIPS.forEach((c) => { if (!existsSync(path.join(rawDir, c.file))) die(`找不到原始素材 raw/${c.file}（清单是按它识别的）。把它放回 raw/`); if (c.audio && !existsSync(path.join(rawDir, c.audio.file))) die(`找不到另外录的声音 raw/${c.audio.file}`); });
TAKES.forEach((t) => ['cutHead', 'cutTail'].forEach((k) => { if (t[k] !== undefined && (typeof t[k] !== 'string' || !t[k].trim())) die(`src/takes.js 的 ${t.id} 的 ${k} 要写成要去掉的那几个字，如 ${k}: '然后'`); }));
if (!TAKES.some((t) => t.keep)) die('src/takes.js 里所有句子都是 keep: false，没有东西可剪');

// ---------- 每句话留哪一段 ----------
const tmp = mkdtempSync(path.join(os.tmpdir(), 'thm-cut-'));
const joined = new Set(RAW_JOINED);
const dbs = CLIPS.map((c, i) => envelope(loadPcm(path.join(rawDir, c.file), tmp, `clip${i}`)));
const P = PAUSES[C.pause];
const risky = [];  // 不得不切在连着说的话中间的刀口

// ---------- 去掉句首 / 句尾的口头语（cutHead / cutTail）：按逐词时间找到那个词，刀口落在它和相邻词之间最安静的地方 ----------
const norm = (x) => String(x).replace(/[\s，,。.！!？?、；;：:“”"'‘’（）()\[\]【】…—\-~]/g, '').toLowerCase();
const trimmed = [];
const TK = TAKES.map((t) => {
  if (!t.keep || (!t.cutHead && !t.cutTail)) return t;
  const where = `src/takes.js 的 ${t.id}`;
  const words = RAW_WORDS[t.id] || [];
  if (!words.length) die(`${where} 写了 cutHead / cutTail，但这句没有逐词时间，没法定位。重跑 npm run raw -- --force，或者整句 keep: false`);
  const x = {...t, _origFrom: t.from, _origTo: t.to};
  let ws = words, text = t.text;
  const db = dbs[t.clip], quiet = CLIPS[t.clip].noise + 6;
  if (t.cutHead) {
    const want = norm(t.cutHead);
    if (!norm(text).startsWith(want)) die(`${where} 的 cutHead 写的是「${t.cutHead}」，但这句不是以它开头：「${t.text}」`);
    let acc = '', k = 0;
    while (k < ws.length && acc.length < want.length) acc += norm(ws[k++][0]);
    if (acc !== want) die(`${where}：识别时「${t.cutHead}」和后面的字连成了一个词「${acc}」，只能整个词一起去掉：cutHead: '${acc}'`);
    if (k >= ws.length) die(`${where}：去掉「${t.cutHead}」整句就没了，直接写 keep: false`);
    const a = ws[k - 1][2], b = ws[k][1];
    const v = valleyNear(db, (a + b) / 2, Math.max(0.04, (b - a) / 2 + 0.04));
    x.from = x._hardStart = r2(Math.min(Math.max(v.t, a - 0.02), b));
    if (v.db > quiet) risky.push({take: x, side: '前'});
    ws = ws.slice(k);
    let n = 0;
    // 文字里去掉开头那几个字（跳过标点和方括号）
    let i = 0; while (i < text.length && n < want.length) { if (norm(text[i])) n++; i++; }
    text = text.slice(i).replace(/^[\s，,、。]+/, '');
    trimmed.push(`${t.id} 去掉开头的「${t.cutHead}」`);
  }
  if (t.cutTail) {
    const want = norm(t.cutTail);
    if (!norm(text).endsWith(want)) die(`${where} 的 cutTail 写的是「${t.cutTail}」，但这句不是以它结尾：「${t.text}」`);
    let acc = '', k = ws.length;
    while (k > 0 && acc.length < want.length) acc = norm(ws[--k][0]) + acc;
    if (acc !== want) die(`${where}：识别时「${t.cutTail}」和前面的字连成了一个词「${acc}」，只能整个词一起去掉：cutTail: '${acc}'`);
    if (k <= 0) die(`${where}：去掉「${t.cutTail}」整句就没了，直接写 keep: false`);
    const a = ws[k - 1][2], b = ws[k][1];
    const v = valleyNear(db, (a + b) / 2, Math.max(0.04, (b - a) / 2 + 0.04));
    x.to = x._hardEnd = r2(Math.max(Math.min(v.t, b + 0.02), a));
    if (v.db > quiet) risky.push({take: x, side: '后'});
    ws = ws.slice(0, k);
    let n = 0, i = text.length; while (i > 0 && n < want.length) { i--; if (norm(text[i])) n++; }
    text = text.slice(0, i).replace(/[\s，,、。]+$/, '');
    trimmed.push(`${t.id} 去掉结尾的「${t.cutTail}」`);
  }
  // 方括号被切开了就补上
  if ((text.match(/\[/g) || []).length > (text.match(/\]/g) || []).length) text += ']';
  if ((text.match(/\]/g) || []).length > (text.match(/\[/g) || []).length) text = '[' + text;
  x.text = text;
  x.words = ws;
  return x;
});
const kept = TK.filter((t) => t.keep);
const wordsOf = (t) => t.words || RAW_WORDS[t.id] || [];
const spans = [];  // {clip, s, e, takes: []}
TK.forEach((t, i) => {
  if (!t.keep) return;
  const prev = TK[i - 1] && TK[i - 1].clip === t.clip ? TK[i - 1] : null;
  const next = TK[i + 1] && TK[i + 1].clip === t.clip ? TK[i + 1] : null;
  // 邻句去掉了口头语的话，停顿按它原来的边界算：去掉的那个词不能被当成停顿留进来
  const prevTo = prev ? prev._origTo ?? prev.to : 0, nextFrom = next ? next._origFrom ?? next.from : CLIPS[t.clip].duration;
  const tFrom = t._origFrom ?? t.from, tTo = t._origTo ?? t.to;
  const gapPrev = prev ? tFrom - prevTo : tFrom, gapNext = next ? nextFrom - tTo : CLIPS[t.clip].duration - tTo;
  const whole = (gap) => gap <= (P.max ?? P.lead + P.tail);  // 停顿本来就不长：整段留着，不动刀
  let s, e;
  // 开头
  if (t._hardStart !== undefined) s = t._hardStart;
  else if (prev && prev.keep && whole(gapPrev) && prev._hardEnd === undefined) s = t.from - gapPrev / 2;
  else if (prev && !prev.keep && gapPrev < 0.12) {
    const v = valleyNear(dbs[t.clip], t.from);
    s = v.t;
    if (v.db > CLIPS[t.clip].noise + 6) risky.push({take: t, side: '前'});
  } else s = t.from - Math.min(P.lead, gapPrev * (prev ? 0.5 : 1));
  // 结尾
  if (t._hardEnd !== undefined) e = t._hardEnd;
  else if (next && next.keep && whole(gapNext) && next._hardStart === undefined) e = t.to + gapNext / 2;
  else if (next && !next.keep && gapNext < 0.12) {
    const v = valleyNear(dbs[t.clip], t.to);
    e = v.t;
    if (v.db > CLIPS[t.clip].noise + 6) risky.push({take: t, side: '后'});
  } else e = t.to + Math.min(P.tail, gapNext * (next ? 0.5 : 1));
  const last = spans[spans.length - 1];
  // 外录的偏移变了（素材在这里被裁过），就从这里断开成两段，各取各的声音
  if (last && last.clip === t.clip && s <= last.e + 0.5 / FPS && Math.abs(aoffOf(t) - aoffOf(last.takes[0])) < 0.02) { last.e = e; last.takes.push(t); }
  else spans.push({clip: t.clip, s: Math.max(0, s), e, takes: [t]});
});
// 对齐到整帧（统一用 int(x*fps+0.5)，不同工具的四舍五入不一样会差一帧）
const fr = (x) => Math.floor(x * FPS + 0.5);
let outFrame = 0;
spans.forEach((sp, k) => {
  sp.a = Math.max(fr(sp.s), k > 0 && spans[k - 1].clip === sp.clip ? spans[k - 1].b : 0);
  sp.b = Math.max(sp.a + 1, Math.min(fr(sp.e), Math.floor(CLIPS[sp.clip].duration * FPS)));
  sp.out = outFrame;
  outFrame += sp.b - sp.a;
});
const cutFrames = outFrame;
// 加速：挑帧（不是混帧），画面不糊
const speedPick = (n) => C.speed === 1 || n === Math.round(C.speed * Math.round(n / C.speed));
let finalFrames = 0;
for (let n = 0; n < cutFrames; n++) if (speedPick(n)) finalFrames++;
const duration = finalFrames / FPS;

// ---------- 句子时间轴：原片时间 → 成片时间（剪辑表是自己算的，换算是精确的） ----------
const spanOf = new Map();
spans.forEach((sp) => sp.takes.forEach((t) => spanOf.set(t.id, sp)));
const map = (t, sp) => r2(Math.max(0, Math.min(duration, (sp.out + (t * FPS - sp.a)) / FPS / C.speed)));
const sentences = kept.map((t) => {
  const sp = spanOf.get(t.id);
  return {from: map(t.from, sp), to: map(t.to, sp), text: t.text, words: wordsOf(t).map((w) => [w[0], map(w[1], sp), map(w[2], sp)]), take: t.id, genText: t.text};
});
sentences.forEach((s, i) => { if (i > 0 && s.from < sentences[i - 1].to) s.from = sentences[i - 1].to; if (s.to <= s.from) s.to = r2(s.from + 0.1); });

// ---------- 报告（--dry 到这里为止） ----------
const rawTotal = CLIPS.reduce((n, c) => n + c.duration, 0);
const dropped = TAKES.filter((t) => !t.keep);
const report = () => {
  console.log(`原始素材 ${r2(rawTotal)} 秒 → 口播 ${r2(duration)} 秒（${spans.length} 段拼起来${C.speed !== 1 ? `，整体 ${C.speed} 倍速` : ''}）。`);
  console.log(`去掉 ${dropped.length} 句不要的；句子之间的气口按「${{tight: '紧（约 0.35 秒）', loose: '松（约 0.8 秒）', keep: '原样'}[C.pause]}」留。`);
  CLIPS.forEach((c) => { if (c.audio) console.log(`${c.file} 的声音换成了 ${c.audio.file}。`); });
  if (trimmed.length) console.log(`去掉的口头语：${trimmed.join('；')}。`);
  if (risky.length) {
    console.log(`\n！ 有 ${risky.length} 处刀口切在连着说的话中间（去掉的那句和留下的这句之间没有停顿），可能切到字，剪完请听一下：`);
    risky.forEach((x) => { const s = sentences.find((y) => y.take === x.take.id); console.log(`   成片第 ${x.side === '前' ? s.from : s.to} 秒，「${x.take.text}」的${x.side}面（${x.take.id}）`); });
  }
};
if (has('dry')) { report(); rmSync(tmp, {recursive: true, force: true}); process.exit(0); }

// ---------- 剪：画面一遍（不带声音），声音一遍（只编码一次），最后合起来 ----------
const dest = path.join(root, 'public', CONFIG.talk);
mkdirSync(path.dirname(dest), {recursive: true});
const ff = (args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], {stdio: ['ignore', 'ignore', 'inherit'], maxBuffer: 1 << 28});
const used = [...new Set(spans.map((s) => s.clip))];
const W = CLIPS[used[0]].width, H = CLIPS[used[0]].height;
console.log(`剪画面（${spans.length} 段）…`);
{
  const inputs = used.flatMap((c) => ['-i', path.join(rawDir, CLIPS[c].file)]);
  const parts = used.map((c, i) => {
    const expr = spans.filter((s) => s.clip === c).map((s) => `between(n\\,${s.a}\\,${s.b - 1})`).join('+');
    return `[${i}:v]fps=${FPS},select='${expr}',setpts=N/(${FPS}*TB),scale=${W - (W % 2)}:${H - (H % 2)},setsar=1,format=yuv420p[v${i}]`;
  });
  const cat = used.length > 1 ? `${used.map((_, i) => `[v${i}]`).join('')}concat=n=${used.length}:v=1:a=0[vc]` : '[v0]null[vc]';
  const sp = C.speed === 1 ? '[vc]null[vo]' : `[vc]select='eq(n\\,round(${C.speed}*round(n/${C.speed})))',setpts=N/(${FPS}*TB)[vo]`;
  const graph = path.join(tmp, 'v.txt');
  writeFileSync(graph, [...parts, cat, sp].join(';\n'));
  ff([...inputs, '-filter_complex_script', graph, '-map', '[vo]', '-an', '-r', String(FPS), '-c:v', 'libx264', '-crf', '17', '-preset', 'fast', '-pix_fmt', 'yuv420p', path.join(tmp, 'v.mp4')]);
}
console.log('剪声音…');
{
  // 每一段从哪条声音里取：有对齐好的外录就用外录（时间加上错开的秒数），否则用素材自己的
  const srcs = [];
  const srcIndex = (file) => { let i = srcs.indexOf(file); if (i < 0) { srcs.push(file); i = srcs.length - 1; } return i; };
  const segs = spans.map((s) => {
    const c = CLIPS[s.clip];
    const off = c.audio ? aoffOf(s.takes[0]) : 0;
    return {src: srcIndex(path.join(rawDir, c.audio ? c.audio.file : c.file)), a: Math.max(0, s.a / FPS + off), d: (s.b - s.a) / FPS};
  });
  const lines = [];
  srcs.forEach((_, i) => {
    const mine = segs.map((s, k) => ({...s, k})).filter((s) => s.src === i);
    lines.push(`[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,asplit=${mine.length}${mine.map((s) => `[s${s.k}]`).join('')}`);
    // 每段补够整帧的长度（素材结尾声音可能比画面短一点），接缝才不会越攒越偏
    mine.forEach((s) => lines.push(`[s${s.k}]atrim=start=${s.a.toFixed(5)}:duration=${s.d.toFixed(5)},asetpts=PTS-STARTPTS,apad=whole_dur=${s.d.toFixed(5)},atrim=duration=${s.d.toFixed(5)}[a${s.k}]`));
  });
  lines.push(`${segs.map((_, k) => `[a${k}]`).join('')}concat=n=${segs.length}:v=0:a=1${C.speed === 1 ? '' : `,atempo=${C.speed}`}[ao]`);
  const graph = path.join(tmp, 'a.txt');
  writeFileSync(graph, lines.join(';\n'));
  const wav = path.join(tmp, 'a.wav');
  ff([...srcs.flatMap((f) => ['-i', f]), '-filter_complex_script', graph, '-map', '[ao]', '-c:a', 'pcm_s16le', wav]);
  // 响度：整体加减音量 + 限幅，量一遍差多少再补，最多三轮（一遍到位的做法常常差一两个单位；也不做动态压缩，免得声音发闷）
  const measure = (filter) => { const m = run('ffmpeg', ['-hide_banner', '-i', wav, '-af', `${filter ? filter + ',' : ''}ebur128`, '-f', 'null', '-']).stderr.match(/I:\s+(-?[\d.]+) LUFS/g); return m ? Number(m.pop().replace(/[^-\d.]/g, '')) : NaN; };
  const chain = (g) => `volume=${g.toFixed(2)}dB,alimiter=limit=0.84:attack=5:release=80:level=false`;
  let gain = C.loudness - measure('');
  let af = `loudnorm=I=${C.loudness}:TP=-1.5:LRA=11`;
  if (Number.isFinite(gain)) {
    gain = Math.max(-20, Math.min(40, gain));
    for (let k = 0; k < 3; k++) { const miss = C.loudness - measure(chain(gain)); if (!Number.isFinite(miss) || Math.abs(miss) < 0.3) break; gain = Math.max(-20, Math.min(40, gain + miss)); }
    af = chain(gain);
  }
  ff(['-i', wav, '-af', af, '-ar', '48000', '-ac', '2', '-c:a', 'aac', '-b:a', '192k', path.join(tmp, 'a.m4a')]);
}
ff(['-i', path.join(tmp, 'v.mp4'), '-i', path.join(tmp, 'a.m4a'), '-map', '0:v', '-map', '1:a', '-c', 'copy', '-shortest', '-movflags', '+faststart', dest]);

// ---------- 写句子时间轴和剪辑表 ----------
const outDur = durationOf(dest) || duration;
const senFile = path.join(root, 'src/sentences.js');
// 上次剪完以后在 sentences.js 里改过的字（错字、关键词方括号、英文补中文），按句子来源（R 编号）原样接过来，不被 takes.js 的原文盖掉
let kept0 = 0;
if (existsSync(senFile) && !readFileSync(senFile, 'utf8').includes('这份是演示内容')) {
  copyFileSync(senFile, path.join(root, 'src/sentences.backup.js'));
  try {
    const old = await load('src/sentences.js');
    const src = old.FROM_TAKES || {};
    const edited = new Map();
    (old.SENTENCES || []).forEach((x) => { const f = src[x.id]; if (f && typeof x.text === 'string' && x.text !== f[1]) edited.set(f[0], x.text); });
    sentences.forEach((x) => {
      if (!edited.has(x.take)) return;
      let t = edited.get(x.take);
      const tk = TK.find((k) => k.id === x.take);
      // 这次新加了 cutHead / cutTail：接过来的字里也去掉
      const strip = (str, w, tail) => { const want = norm(w); let n = 0, i = tail ? str.length : 0; while (tail ? i > 0 : i < str.length) { const ch = str[tail ? i - 1 : i]; if (n >= want.length) break; if (norm(ch)) n++; tail ? i-- : i++; } return tail ? str.slice(0, i).replace(/[\s，,、。]+$/, '') : str.slice(i).replace(/^[\s，,、。]+/, ''); };
      if (tk.cutTail && norm(t).endsWith(norm(tk.cutTail))) t = strip(t, tk.cutTail, true);
      if (tk.cutHead && norm(t).startsWith(norm(tk.cutHead))) t = strip(t, tk.cutHead, false);
      x.text = t; kept0++;
    });
  } catch {}
}
writeSentences(senFile, sentences.map((s) => ({...s, to: Math.min(s.to, r2(outDur))})), outDur, `由 npm run cut 从 raw/ 下的原始素材剪出来时一起生成。重剪时，你在这里改过的字会保留`);
const mmss = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
mkdirSync(path.join(root, 'out'), {recursive: true});
writeFileSync(path.join(root, 'out/剪辑表.md'), [
  '# 剪辑表', '',
  `原始素材 ${r2(rawTotal)} 秒 → 口播 ${r2(outDur)} 秒。气口：${C.pause}；速度：${C.speed} 倍。`, '',
  '| 成片时间 | 原片 | 原片时间 | 说了什么 |', '|---|---|---|---|',
  ...spans.map((s) => `| ${mmss(s.out / FPS / C.speed)}–${mmss((s.out + s.b - s.a) / FPS / C.speed)} | ${CLIPS[s.clip].file} | ${mmss(s.a / FPS)}–${mmss(s.b / FPS)} | ${s.takes.map((t) => t.text).join(' ').replace(/\|/g, '｜')} |`),
  '', '## 去掉的句子', '',
  ...(dropped.length ? dropped.map((t) => `- ${t.id} ${CLIPS[t.clip].file} ${mmss(t.from)}「${t.text}」${t.why ? `—— ${t.why}` : ''}`) : ['（没有）']), '',
].join('\n'));

// ---------- 验收：把剪好的口播重新量一遍，看每句话是不是落在有声音的地方、每个接缝是不是安静的 ----------
const pcm = loadPcm(dest, tmp, 'out');
const db = envelope(pcm);
const {thr} = vad(db);
const voiced = (a, b) => { let n = 0, m = 0; for (let i = Math.round(a * 100); i < Math.min(db.length, Math.round(b * 100)); i++) { m++; if (db[i] > thr) n++; } return m ? n / m : 0; };
const off = sentences.filter((s) => voiced(s.from, s.to) < 0.5);
// 每个刀口两边分开看：刀口前 40 毫秒还很响 = 字尾被削掉了；刀口后 40 毫秒一上来就很响 = 字头被削掉了。
// （两边一起看的话，另一边总有一段留出来的停顿，永远显示「安静」，切到字也查不出来）
const loud = thr + 6;
const avg = (a, b) => { let n = 0, m = 0; for (let i = Math.max(0, a); i <= Math.min(db.length - 1, b); i++) { n += db[i]; m++; } return m ? n / m : -99; };
const seams = [];
spans.slice(1).forEach((sp, k) => {
  const t = sp.out / FPS / C.speed, c = Math.round(t * 100);
  if (c < 5 || c > db.length - 5) return;
  const L = spans[k];
  const before = avg(c - 4, c - 2), after = avg(c, c + 2);
  const srcDb = dbs[L.clip], q = CLIPS[L.clip].noise + 6;
  if (before > loud) {
    // 原片里从这一刀往后，还要多久声音才落下来
    let j = Math.round(L.b / FPS * 100); const j0 = j; while (j < srcDb.length - 1 && j - j0 < 60 && srcDb[j] > q) j++;
    seams.push({t, how: `「${L.takes[L.takes.length - 1].text.slice(-8)}」（${L.takes[L.takes.length - 1].id}）的字尾被切掉了${j - j0 < 60 ? `，原片里再往后约 ${(j - j0) * 10} 毫秒声音才落下来` : ''}`});
  }
  if (after > loud) {
    const R = sp, rDb = dbs[R.clip], rq = CLIPS[R.clip].noise + 6;
    let j = Math.round(R.a / FPS * 100); const j0 = j; while (j > 0 && j0 - j < 60 && rDb[j - 1] > rq) j--;
    seams.push({t, how: `「${R.takes[0].text.slice(0, 8)}」（${R.takes[0].id}）的字头被切掉了${j0 - j < 60 ? `，原片里要往前约 ${(j0 - j) * 10} 毫秒才是开头` : ''}`});
  }
});
const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', dest]).stdout || '{}');
const nAudio = (probe.streams || []).filter((s) => s.codec_type === 'audio').length;
const lufs = (run('ffmpeg', ['-hide_banner', '-i', dest, '-af', 'ebur128', '-f', 'null', '-']).stderr.match(/I:\s+(-?[\d.]+) LUFS/g) || []).pop();
rmSync(tmp, {recursive: true, force: true});

// 记一笔这次是按什么设置剪的，npm run next 用它判断口播是不是最新的
const stateFile = path.join(root, '.progress.json');
const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : {ok: {}};
state.cut = {key: JSON.stringify([C.pause, C.speed, C.loudness]), at: new Date().toISOString()};
writeFileSync(stateFile, JSON.stringify(state, null, 2));

console.log(`\n剪好了：public/${CONFIG.talk}`);
report();
const badSeams = new Set(seams.map((x) => x.t)).size;
console.log(`\n验收（量的是剪好的成品）：音轨 ${nAudio} 条；响度 ${lufs ? lufs.replace(/I:\s+/, '') : '没量出来'}（目标 ${C.loudness}）；${sentences.length} 句里 ${sentences.length - off.length} 句落在有声音的位置；${spans.length - 1} 个刀口里 ${spans.length - 1 - badSeams} 个两边都是安静的。`);
if (kept0) console.log(`你在 sentences.js 里改过的 ${kept0} 句文字，这次照旧保留了。`);
if (off.length) console.log(`！ 这几句的位置上声音很弱，时间可能没对上，听一下：${off.slice(0, 6).map((s) => `第 ${s.from} 秒「${s.text.slice(0, 8)}」`).join('，')}`);
if (seams.length) {
  console.log(`✗ 有 ${badSeams} 个刀口切在字里（一刀下去声音没落就断了，听起来是被吞掉半个字）：`);
  seams.slice(0, 10).forEach((x) => console.log(`   成片第 ${r2(x.t)} 秒：${x.how}`));
  console.log('   改法：手改过 takes.js 的 from / to 就改回去（改坏了重跑 npm run raw -- --force）；想去掉句首句尾的口头语用 cutHead / cutTail；');
  console.log('   连着说没有停顿的地方，换一句留（同一句话说过几遍的话），或者请用户听一下能不能接受。');
}
console.log('句子时间轴已写进 src/sentences.js；每一段对应原片哪里见 out/剪辑表.md。');
console.log('\n下一步：npm run next。');
