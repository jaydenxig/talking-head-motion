// 自检：这台电脑上做口播动效需要的东西齐不齐，缺什么、怎么补，用大白话说。
//   npm run doctor
// 必需的缺了，退出码是 1；可选的缺了只提醒。
import {root, isWin} from './env.mjs';
import {spawnSync} from 'node:child_process';
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const ok = (cmd, args = ['-version']) => spawnSync(cmd, args, {stdio: 'ignore', shell: false}).status === 0;

// Remotion 渲染时要用的无头浏览器放在哪（和 @remotion/renderer 自己找的位置一致）
export const browserInfo = () => {
  const plat = process.platform === 'darwin' ? (process.arch === 'arm64' ? 'mac-arm64' : 'mac-x64')
    : process.platform === 'win32' ? 'win64'
    : process.arch === 'arm64' ? 'linux-arm64' : 'linux64';
  const folder = path.join(root, 'node_modules/.remotion/chrome-headless-shell', plat);
  const exe = path.join(folder, `chrome-headless-shell-${plat}`, plat === 'win64' ? 'chrome-headless-shell.exe' : plat === 'linux-arm64' ? 'headless_shell' : 'chrome-headless-shell');
  let version = null;
  try {
    const src = readFileSync(path.join(root, 'node_modules/@remotion/renderer/dist/browser/BrowserFetcher.js'), 'utf8');
    version = (src.match(/TESTED_VERSION\s*=\s*'([\d.]+)'/) || [])[1] || null;
  } catch {}
  return {plat, folder, exe, version};
};

export const check = async () => {
  const items = [];
  const add = (need, name, pass, fix, note) => items.push({need, name, pass, fix, note});

  const major = Number(process.versions.node.split('.')[0]);
  add(true, 'Node.js 18 以上', major >= 18, '装一个新版 Node.js（nodejs.org 下载安装包），或者双击「一键安装」', `现在是 ${process.versions.node}`);

  const deps = existsSync(path.join(root, 'node_modules/remotion'));
  add(true, '模板依赖（Remotion 等）', deps, '在 template 文件夹里跑 npm install，或者双击「一键安装」');

  const ff = ok('ffmpeg') && ok('ffprobe');
  add(true, 'ffmpeg（剪辑、拼图要用）', ff, '双击「一键安装」会自动装一份；也可以自己装：macOS 用 brew install ffmpeg，Windows 用 winget install ffmpeg');

  const b = browserInfo();
  const envBrowser = process.env.REMOTION_BROWSER && existsSync(process.env.REMOTION_BROWSER);
  add(true, '渲染用的浏览器（出静帧、出成片要用）', envBrowser || existsSync(b.exe),
    '双击「一键安装」会下载（约 90 MB）；没下载成功的话，第一次渲染时 Remotion 会自己再下一次（那次要能访问谷歌）');

  const sfxDir = path.join(root, 'public/sfx');
  const sfx = existsSync(sfxDir) && readdirSync(sfxDir).some((f) => f.endsWith('.mp3'));
  add(true, '音效文件', sfx, '跑 npm run sfx，或者双击「一键安装」');

  // 下面是可选的
  let whisper = null;
  try { whisper = (await import(pathToFileURL(path.join(root, 'tools/speech.mjs')).href)).findWhisper(); } catch {}
  add(false, '语音识别（whisper.cpp + 模型）', !!whisper,
    process.platform === 'darwin'
      ? '想装（约 600 MB）：跑 npm run setup -- --whisper，或者再双击一次「一键安装」选是。不装也行：用剪映识别字幕、导出 .srt，跑 npm run timeline -- --srt 字幕.srt'
      : '不装也行：用剪映识别字幕、导出 .srt，跑 npm run timeline -- --srt 字幕.srt。想装的话见 template/README.md',
    whisper ? path.basename(whisper.model) : '没装的话：口播要先自己剪好，原始素材自动挑句子（npm run raw）用不了');

  if (process.platform === 'darwin') {
    add(false, '自动找脸、找字（macOS 自带识别）', ok('swiftc', ['--version']), '装 Xcode 命令行工具：在终端跑 xcode-select --install');
  } else {
    add(false, '自动找脸、找字', false, '这台电脑用不了（只支持 macOS）。小头像按画面正中裁，坐得偏就在 config.js 里手填 source 和 avatar.crop', null);
  }

  const py = isWin ? 'python' : 'python3';
  add(false, 'Python + Pillow（只有生成卡通占位视频要用）', ok(py, ['-c', 'import PIL']), `装 Python 后跑：${py} -m pip install pillow。有自己的口播就用不到`);

  return items;
};

export const report = (items) => {
  const lines = [];
  const need = items.filter((i) => i.need), opt = items.filter((i) => !i.need);
  lines.push('必需：');
  for (const i of need) lines.push(`  ${i.pass ? '✓' : '✗'} ${i.name}${i.note && !i.pass ? `（${i.note}）` : ''}${i.pass ? '' : `\n      怎么补：${i.fix}`}`);
  lines.push('可选：');
  for (const i of opt) lines.push(`  ${i.pass ? '✓' : '–'} ${i.name}${i.pass && i.note ? `（${i.note}）` : ''}${i.pass ? '' : `\n      ${i.fix}${i.note ? `\n      ${i.note}` : ''}`}`);
  const missing = need.filter((i) => !i.pass);
  lines.push('');
  lines.push(missing.length ? `还缺 ${missing.length} 样必需的，补齐再开始。` : '必需的都齐了，可以开始做了。');
  return {text: lines.join('\n'), ready: !missing.length};
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const {text, ready} = report(await check());
  console.log(text);
  process.exit(ready ? 0 : 1);
}
