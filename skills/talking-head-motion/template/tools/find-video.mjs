// 找视频：在「下载、桌面、影片、文稿、图片」里找最近的视频，编上号列出来，让用户挑。
// 用户不用发完整路径，也不用把几百 MB 的视频传进对话框。
//
//   npm run find                      # 最近的 12 条
//   npm run find -- 出镜              # 文件名或所在文件夹里带「出镜」的（几个词就都要带）
//   npm run find -- 第二十二期 --all   # 不限条数
//   npm run find -- --in /Volumes/移动硬盘   # 再多找一个地方（外接硬盘、别的文件夹）
//
// 挑好以后：npm run use -- 编号（已经剪好的加 --cut）
import {root} from './env.mjs';
import {spawnSync} from 'node:child_process';
import {existsSync, readdirSync, statSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const VID = /\.(mp4|mov|m4v|webm|mkv)$/i;
const listFile = path.join(root, '.found-videos.json');
const home = os.homedir();
const argv = process.argv.slice(2);
const showAll = argv.includes('--all');
const extra = argv.flatMap((a, i) => (argv[i - 1] === '--in' ? [path.resolve(a.replace(/^~(?=$|[\/\\])/, home))] : []));
const words = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--in').map((w) => w.toLowerCase());

const bases = [...new Set([
  ...extra,
  ...['Downloads', 'Desktop', 'Movies', 'Videos', 'Documents', 'Pictures'].map((d) => path.join(home, d)),
  ...(process.platform === 'win32' ? ['OneDrive/Desktop', 'OneDrive/Documents', 'OneDrive/Videos'].map((d) => path.join(home, d)) : []),
])].filter((d) => existsSync(d));

// 不进去找的：程序、库、隐藏文件夹，和这个模板自己（out/、public/ 里是做出来的东西）
const SKIP_DIR = /^(node_modules|Library|AppData|Applications|\$RECYCLE\.BIN)$|\.(app|photoslibrary|fcpbundle|imovielibrary|bundle|localized)$/i;
const found = [];
const seen = new Set();
const walk = (dir, depth) => {
  let ents;
  try { ents = readdirSync(dir, {withFileTypes: true}); } catch { return; }
  for (const e of ents) {
    if (e.name.startsWith('.') || e.name.startsWith('~')) continue;
    const p = path.join(dir, e.name);
    if (p === root || p.startsWith(root + path.sep)) continue;
    if (e.isDirectory()) { if (depth < 5 && !SKIP_DIR.test(e.name)) walk(p, depth + 1); continue; }
    if (!VID.test(e.name)) continue;
    try {
      const s = statSync(p);
      const key = `${s.dev}-${s.ino}`;
      if (s.size < 500e3 || seen.has(key)) continue;  // 太小的多半是缩略图、片段
      seen.add(key);
      found.push({file: p, size: s.size, mtime: s.mtimeMs});
    } catch {}
  }
};
for (const b of bases) walk(b, 0);

const rel = (p) => (p.startsWith(home + path.sep) ? `~/${path.relative(home, p).split(path.sep).join('/')}` : p);
const hits = found
  .filter((f) => words.every((w) => rel(f.file).toLowerCase().includes(w)))
  .sort((a, b) => b.mtime - a.mtime);

const probe = (file) => {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], {encoding: 'utf8'});
  if (r.status !== 0) return null;
  try {
    const j = JSON.parse(r.stdout);
    const v = (j.streams || []).find((s) => s.codec_type === 'video');
    if (!v) return null;
    const rot = Number((v.side_data_list || []).map((x) => x.rotation).find((x) => x !== undefined) ?? v.tags?.rotate ?? 0);
    const swap = Math.abs(rot) % 180 === 90;
    return {
      w: swap ? v.height : v.width, h: swap ? v.width : v.height,
      dur: Number(j.format?.duration || v.duration || 0),
      audio: (j.streams || []).some((s) => s.codec_type === 'audio'),
    };
  } catch { return null; }
};
const when = (ms) => {
  const d = new Date(ms), now = new Date();
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const days = Math.floor((new Date(now.toDateString()) - new Date(d.toDateString())) / 864e5);
  return days === 0 ? `今天 ${hm}` : days === 1 ? `昨天 ${hm}` : d.getFullYear() === now.getFullYear() ? `${d.getMonth() + 1} 月 ${d.getDate()} 日` : `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`;
};
const mmss = (s) => (s >= 60 ? `${Math.floor(s / 60)} 分 ${Math.round(s % 60)} 秒` : `${Math.round(s)} 秒`);
const size = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.round(b / 1e6)} MB`);

// 口播一定有声音：没声音的（剪辑中间文件、录屏素材）和 8 秒以下的片段默认不列，--all 才全列
const want = showAll ? 200 : 12;
const shown = [];
let hidden = 0, probed = 0;
for (const f of hits) {
  if (shown.length >= want || (!showAll && probed >= 120)) break;
  f.meta = probe(f.file); probed++;
  if (!showAll && (!f.meta || !f.meta.audio || f.meta.dur < 8)) { hidden++; continue; }
  shown.push(f);
}
// 同一个文件夹里、前后一天内的录音：多半是另外录的更清楚的声音，提一句
const AUD = /\.(m4a|mp3|wav|aac|flac)$/i;
const siblingsAudio = (f) => {
  try {
    const dir = path.dirname(f.file);
    return readdirSync(dir).filter((n) => AUD.test(n) && !n.startsWith('.')).map((n) => path.join(dir, n))
      .filter((p) => { const s = statSync(p); return s.size > 100e3 && Math.abs(s.mtimeMs - f.mtime) < 864e5; }).slice(0, 3);
  } catch { return []; }
};
const where = bases.map(rel).join('、');
if (!shown.length) {
  console.log(words.length ? `在 ${where} 里没找到带「${words.join(' ')}」的视频。` : `在 ${where} 里没找到视频。`);
  console.log([
    '问用户：视频大概叫什么、在哪个文件夹（「桌面上的 XX 文件夹」这种说法就行），再 npm run find -- 关键词。',
    '在外接硬盘或别的地方：npm run find -- --in 那个文件夹',
    '用户也可以自己把视频拖进 template/raw/（没剪过的）或者告诉你完整路径，然后 npm run use -- 路径',
  ].join('\n'));
  process.exit(1);
}

console.log(`${words.length ? `带「${words.join(' ')}」的视频` : '最近的视频'}，从新到旧列 ${shown.length} 条${hidden ? `（跳过了 ${hidden} 条没声音或不到 8 秒的）` : ''}。没看到要的：npm run find -- 关键词，或者加 --all 全列：\n`);
shown.forEach((f, i) => {
  const m = f.meta;
  const info = m ? [`${m.h > m.w ? '竖屏' : '横屏'} ${m.w}×${m.h}`, mmss(m.dur), m.audio ? null : '没有声音'] : ['读不出来（可能是坏文件）'];
  console.log(`  ${String(i + 1).padStart(2)}. ${path.basename(f.file)}`);
  console.log(`      ${[rel(path.dirname(f.file)) + '/', ...info, size(f.size), when(f.mtime)].filter(Boolean).join(' · ')}`);
  f.audio = siblingsAudio(f);
  if (f.audio.length) console.log(`      同一个文件夹里还有录音：${f.audio.map((p) => path.basename(p)).join('、')}（问用户是不是另外录的声音；是的话 npm run use -- ${i + 1} --with-audio）`);
});
writeFileSync(listFile, JSON.stringify({at: new Date().toISOString(), files: shown.map((f) => f.file), audio: shown.map((f) => f.audio)}, null, 1));
console.log([
  '',
  '把这个清单给用户看，让用户说是哪一条（说编号、说名字都行）。再问一句这条剪过没有：',
  '  · 没剪过、是原始素材（有说错重来的）：npm run use -- 编号',
  '  · 已经剪好了，只差加动效：npm run use -- 编号 --cut',
  '  · 原始素材分了好几段：npm run use -- 3 1 2（按说话的先后顺序写）',
].join('\n'));
