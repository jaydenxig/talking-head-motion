// 渲染成片。检查没过不会开始。
// 开了音效就一次出两版：out/talk.mp4（有音效）和 out/talk_无音效.mp4——画面只渲染一遍，无音效版只是换一条声音。
//
// 用法：
//   node tools/render.mjs                # npm run render：整片
//   node tools/render.mjs --shots 12     # 只出第 12 镜的一小段预览（几秒钟），改完一处先看这个，满意了再出整片
//   node tools/render.mjs --shots 3,4    # 第 3 到第 4 镜连起来预览
//
// 整片出完会：
//   · 把上一版挪进 out/历史/（带时间，留最近 5 版），在 out/修改记录.md 记一笔
//   · 在 Mac 的访达里（Windows 的资源管理器里）直接选中成片，不用去翻文件夹。不想弹窗：THM_NO_REVEAL=1
// 环境变量 REMOTION_BROWSER 可以指定 Chrome 路径。
import './env.mjs';  // 找得到「一键安装」装进 .runtime/ 的 ffmpeg
import {execFileSync, spawn, spawnSync} from 'node:child_process';
import {appendFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {runLint} from './lint.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : null; };
const {errors, warns, config, project: P} = await runLint();
if (errors.length) {
  console.error(`还有 ${errors.length} 个错误，先改掉再渲染（npm run check 看全部）：`);
  errors.slice(0, 5).forEach((e) => console.error(`✗ ${e.where}：${e.msg}`));
  process.exit(1);
}
if (warns.length) console.log(`检查器还有 ${warns.length} 条提醒（npm run check 能看到），继续渲染。`);
const outDir = path.join(root, 'out');
mkdirSync(outDir, {recursive: true});
const browser = process.env.REMOTION_BROWSER ? [`--browser-executable=${process.env.REMOTION_BROWSER}`] : [];
const remotion = (args) => { const r = spawnSync(process.execPath, [path.join(root, 'node_modules/@remotion/cli/remotion-cli.js'), 'render', 'src/index.js', 'Talk', ...args, ...browser], {cwd: root, stdio: 'inherit'}); if (r.status !== 0) process.exit(r.status ?? 1); };
const two = (n) => String(n).padStart(2, '0');

// 在访达 / 资源管理器里选中这个文件
const reveal = (file) => {
  if (process.env.THM_NO_REVEAL) return;
  try {
    if (process.platform === 'darwin') spawn('open', ['-R', file], {detached: true, stdio: 'ignore'}).unref();
    else if (process.platform === 'win32') spawn('explorer', [`/select,${file}`], {detached: true, stdio: 'ignore'}).unref();
  } catch {}
};

// ---------- 局部预览：只出几镜 ----------
if (arg('shots')) {
  const want = arg('shots').split(',').map(Number).filter((n) => n > 0);
  const picked = P.shots.filter((s) => want.includes(s.index + 1));
  if (!picked.length) { console.error(`没有第 ${arg('shots')} 镜（一共 ${P.shots.length} 镜）。`); process.exit(1); }
  const fps = P.fps;
  const a = Math.max(0, Math.round(Math.min(...picked.map((s) => s.from)) * fps));
  const b = Math.min(Math.round(P.duration * fps) - 1, Math.round(Math.max(...picked.map((s) => s.to)) * fps));
  const name = `预览_第${want.length > 1 ? `${Math.min(...want)}-${Math.max(...want)}` : want[0]}镜.mp4`;
  const dest = path.join(outDir, name);
  console.log(`只出第 ${want.join('、')} 镜（${(a / fps).toFixed(1)}–${(b / fps).toFixed(1)} 秒，带声音），整片不动…`);
  remotion([dest, `--frames=${a}-${b}`]);
  console.log(`\n预览：${dest}\n满意了再跑 npm run render 出整片。`);
  reveal(dest);
  process.exit(0);
}

// ---------- 整片 ----------
const full = path.join(outDir, 'talk.mp4');
const nosfx = path.join(outDir, 'talk_无音效.mp4');
// 上一版留档：挪进 out/历史/，只留最近 5 版（更早的删掉，免得占满硬盘）
const histDir = path.join(outDir, '历史');
const kept = [];
for (const f of [full, nosfx]) {
  if (!existsSync(f)) continue;
  mkdirSync(histDir, {recursive: true});
  const t = statSync(f).mtime;
  const old = `${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())}_${two(t.getHours())}${two(t.getMinutes())}`;
  const to = path.join(histDir, `${path.parse(f).name}_${old}.mp4`);
  renameSync(f, to);
  kept.push(path.relative(root, to));
}
if (existsSync(histDir)) {
  for (const base of ['talk_无音效_', 'talk_']) {
    const vs = readdirSync(histDir).filter((f) => f.startsWith(base) && (base === 'talk_' ? !f.startsWith('talk_无音效_') : true)).sort();
    vs.slice(0, Math.max(0, vs.length - 5)).forEach((f) => rmSync(path.join(histDir, f), {force: true}));
  }
}
if (kept.length) console.log(`上一版挪到了 ${kept.join('、')}（out/历史/ 只留最近 5 版）`);

remotion([full]);
console.log(`\n成片：${full}`);
if (config.modules && config.modules.sfx) {
  // 无音效版：画面直接复刻上面那条。如果没开配乐，直接拿口播原音轨封装（秒出，不必重跑一遍 Remotion）
  if (!config.modules.music) {
    const talkSrc = path.join(root, 'public', config.talk);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', full, '-i', talkSrc, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', nosfx]);
  } else {
    const wav = path.join(outDir, '.nosfx.wav');
    remotion([wav, '--codec=wav', `--props=${JSON.stringify({noSfx: true})}`, '--log=error']);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', full, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', nosfx]);
    rmSync(wav, {force: true});
  }
  console.log(`无音效版：${nosfx}`);
}

// 修改记录：每出一版记一行，回头想比「上一版那个开头」能对上是哪个文件
const log = path.join(outDir, '修改记录.md');
if (!existsSync(log)) appendFileSync(log, '# 修改记录\n\n每次 npm run render 出整片记一行。旧版在 out/历史/，文件名里的时间就是那一版出片的时间。\n\n| 出片时间 | 时长 | 镜数 | 风格 | 横竖 |\n|---|---|---|---|---|\n');
const styleName = typeof config.style === 'string' ? config.style : JSON.stringify(config.style);
const done = statSync(full).mtime;  // 和 out/历史/ 里的文件名用同一个时间（出完片的那一分钟）
appendFileSync(log, `| ${done.getFullYear()}-${two(done.getMonth() + 1)}-${two(done.getDate())} ${two(done.getHours())}:${two(done.getMinutes())} | ${P.duration.toFixed(1)} 秒 | ${P.shots.length} | ${styleName.replace(/\|/g, '｜')} | ${config.orientation === 'portrait' ? '竖屏' : '横屏'} |\n`);

console.log([
  '',
  `成片就是这个文件：${full}`,
  (process.platform === 'darwin' || process.platform === 'win32') && !process.env.THM_NO_REVEAL ? '（已经在访达 / 资源管理器里帮用户选中了；把它拖到桌面或直接发给用户都行）' : '',
  '再跑 npm run srt 导出字幕文件。',
].filter(Boolean).join('\n'));
reveal(full);
