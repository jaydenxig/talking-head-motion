// 用这条：把用户挑好的视频放到该放的地方。原文件不动，只复制
// （Mac 上是瞬间完成、不多占硬盘的拷贝，几个 GB 也不用等）。
//
//   npm run use -- 3                 # npm run find 列出来的第 3 条，当原始素材放进 raw/
//   npm run use -- 3 1 2             # 原始素材分了几段：按说话的先后顺序写
//   npm run use -- 3 --cut           # 这条已经剪好了：放成 public/talk.mp4（不是 mp4 / H.264 的先转一下）
//   npm run use -- ~/Downloads/a.mov # 也可以直接给路径；另外录的声音（.m4a / .wav）也这样放进 raw/
//   npm run use -- 1 --with-audio    # 连同 npm run find 在同一个文件夹里看到的录音一起放（另外录的声音）
//   npm run use -- 4 --add           # 往 raw/ 里再加，不把已有的换下来
//
// raw/ 或 public/ 里原来的素材不会删，挪到旁边的「_换下来的」文件夹里。
import {root} from './env.mjs';
import {spawnSync} from 'node:child_process';
import {constants, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const VID = /\.(mp4|mov|m4v|webm|mkv)$/i, AUD = /\.(m4a|mp3|wav|aac|flac|ogg)$/i;
const listFile = path.join(root, '.found-videos.json');
const argv = process.argv.slice(2);
const cut = argv.includes('--cut'), add = argv.includes('--add'), withAudio = argv.includes('--with-audio');
const picks = argv.filter((a) => !a.startsWith('--'));
const die = (m) => { console.error(m); process.exit(1); };

if (!picks.length) die('要用哪条？先跑 npm run find 列出电脑里的视频，再 npm run use -- 编号（已经剪好的加 --cut）');
const found = existsSync(listFile) ? JSON.parse(readFileSync(listFile, 'utf8')) : {files: []};
const list = found.files;
const files = picks.flatMap((a) => {
  if (/^\d+$/.test(a)) {
    if (!list.length) die(`「${a}」是编号，但还没跑过 npm run find。先跑它列出视频，再按编号选`);
    const f = list[Number(a) - 1];
    if (!f) die(`清单里没有第 ${a} 条（一共 ${list.length} 条）。重新跑 npm run find 看看`);
    const aud = (found.audio || [])[Number(a) - 1] || [];
    if (withAudio && !aud.length) die(`第 ${a} 条的文件夹里没看到录音，去掉 --with-audio；录音在别处的话直接写它的路径`);
    return withAudio ? [f, ...aud] : [f];
  }
  return [path.resolve(a.replace(/^~(?=$|[\/\\])/, os.homedir()))];
});
for (const f of files) {
  if (!existsSync(f)) die(`找不到这个文件：${f}\n可能挪走或改名了，重新跑 npm run find 看看`);
  if (!VID.test(f) && !AUD.test(f)) die(`这不是视频或音频：${path.basename(f)}`);
}

// 原来的素材挪到「_换下来的/时间」里，不删
const now = new Date(), two = (n) => String(n).padStart(2, '0');
const stamp = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}_${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`;
const moveAside = (dir, test) => {
  if (!existsSync(dir)) return [];
  const old = readdirSync(dir).filter((f) => !f.startsWith('.') && test(f));
  if (!old.length) return [];
  const to = path.join(dir, '_换下来的', stamp);
  mkdirSync(to, {recursive: true});
  for (const f of old) {
    let dst = path.join(to, f), k = 2;
    while (existsSync(dst)) dst = path.join(to, `${path.parse(f).name}_${k++}${path.parse(f).ext}`);  // 同一秒里换了两次也不覆盖
    renameSync(path.join(dir, f), dst);
  }
  console.log(`${path.relative(root, dir)}/ 里原来的 ${old.length} 个文件挪到了 ${path.relative(root, to)}/（没删）`);
  return old;
};
// 能用 Mac 的「瞬间拷贝」就用（同一块硬盘上不多占空间），不行就普通复制
const copy = (src, dst) => copyFileSync(src, dst, constants.COPYFILE_FICLONE);

const rawDir = path.join(root, 'raw'), pubDir = path.join(root, 'public');
const CONFIG = (await import(pathToFileURL(path.join(root, 'src/config.js')).href)).CONFIG;
const talkName = CONFIG.talk || 'talk.mp4';

// 上一期从原始素材剪的逐句清单还在的话，清空（留一份备份），不然 npm run next 会以为还要接着挑句子
const resetTakes = () => {
  const p = path.join(root, 'src/takes.js');
  const s = existsSync(p) ? readFileSync(p, 'utf8') : '';
  if (!/export const TAKES = \[\s*\{/.test(s)) return;
  writeFileSync(path.join(root, 'src/takes.backup.js'), s);
  writeFileSync(p, [
    '// 原始素材逐句清单：npm run raw 识别 raw/ 下的口播后会写到这里。现在是空的。',
    '// 口播已经剪好、直接放在 public/ 的话，用不到这个文件。',
    'export const CLIPS = [];', 'export const TAKES = [];', 'export const RAW_JOINED = [];', 'export const RAW_WORDS = {};', '',
  ].join('\n'));
  console.log('上一期的逐句清单 src/takes.js 清空了（备份在 src/takes.backup.js）');
};

if (cut) {
  if (withAudio) die('--with-audio 是给没剪过的原始素材用的；已经剪好的视频不用另配声音');
  if (files.length !== 1 || !VID.test(files[0])) die('--cut 是「这条已经剪好了」，只能给一条视频');
  const src = files[0], dst = path.join(pubDir, talkName);
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', src], {encoding: 'utf8'});
  const j = r.status === 0 ? JSON.parse(r.stdout) : {};
  const v = (j.streams || []).find((s) => s.codec_type === 'video');
  const a = (j.streams || []).find((s) => s.codec_type === 'audio');
  if (!v) die(`读不出这条视频：${path.basename(src)}`);
  if (!a) console.log('提醒：这条视频没有声音。');
  moveAside(rawDir, (f) => VID.test(f) || AUD.test(f));
  resetTakes();
  mkdirSync(pubDir, {recursive: true});
  if (existsSync(dst)) moveAside(pubDir, (f) => f === talkName || f === `${talkName}.placeholder.json`);
  // 渲染用的浏览器只认 H.264 的 mp4。苹果手机常拍成 HEVC（.mov），要转一下；10 位色（HDR）的也转成普通 8 位
  const codecOk = v.codec_name === 'h264' && /^yuv420p$/.test(v.pix_fmt || '') && (!a || a.codec_name === 'aac');
  if (codecOk && /\.(mp4|m4v)$/i.test(src)) {
    copy(src, dst);
    console.log(`放好了：public/${talkName}（复制自 ${src}）`);
  } else if (codecOk) {
    // 编码本来就对，只是装在 .mov 里：换个壳就行，几秒钟，画质不动
    const x = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-map', '0:v:0', '-map', '0:a:0?', '-c', 'copy', '-movflags', '+faststart', dst], {stdio: ['ignore', 'inherit', 'inherit']});
    if (x.status !== 0) die('转换失败。可以请用户用剪映重新导出一份 mp4（H.264），再 npm run use -- 路径 --cut');
    console.log(`放好了：public/${talkName}（从 ${src} 换成 mp4，画质没动）`);
  } else {
    console.log(`这条是 ${v.codec_name}${v.pix_fmt ? ' / ' + v.pix_fmt : ''}${a ? ' + ' + a.codec_name : ''}，渲染用的浏览器放不了，转成 H.264 的 mp4（几分钟，画质基本不变）…`);
    const x = spawnSync('ffmpeg', ['-v', 'error', '-stats', '-y', '-i', src, '-map', '0:v:0', '-map', '0:a:0?', '-c:v', 'libx264', '-crf', '17', '-preset', 'fast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', dst], {stdio: ['ignore', 'inherit', 'inherit']});
    if (x.status !== 0) die('转换失败。可以请用户用剪映重新导出一份 mp4（H.264），再 npm run use -- 路径 --cut');
    console.log(`放好了：public/${talkName}（从 ${src} 转出来的）`);
  }
  console.log('\n接着跑 npm run next。');
} else {
  mkdirSync(rawDir, {recursive: true});
  // 要放的就是 raw/ 里现在这几条（重复跑了一次）：什么都不动，免得把已经挑好的句子清掉
  const cur = readdirSync(rawDir).filter((f) => VID.test(f) || AUD.test(f));
  const same = !add && cur.length === files.length && files.every((src) => cur.some((f) => f.endsWith(path.basename(src)) && statSync(path.join(rawDir, f)).size === statSync(src).size));
  if (same) { console.log('raw/ 里已经是这几条了，没动。接着跑 npm run next。'); process.exit(0); }
  if (!add) { moveAside(rawDir, (f) => VID.test(f) || AUD.test(f)); resetTakes(); }
  // 几段素材按给的顺序编号（raw/ 里按文件名排序识别）
  const n = files.length > 1 || add;
  const have = readdirSync(rawDir).filter((f) => VID.test(f) || AUD.test(f)).length;
  files.forEach((src, i) => {
    const name = n ? `${String(have + i + 1).padStart(2, '0')}_${path.basename(src)}` : path.basename(src);
    copy(src, path.join(rawDir, name));
    console.log(`放好了：raw/${name}（复制自 ${src}）`);
  });
  console.log('\n原文件没动。接着跑 npm run next，它会带你识别、挑掉说错重来的句子、剪。');
}
