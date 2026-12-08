// 一键安装的后半段（npm install 之后）：把做口播动效要用的东西装齐，最后自检一遍。
//   npm run setup        # 没装依赖的话会先 npm install（连不上官方源自动换国内镜像）
// 双击仓库根目录的「一键安装-Mac.command」/「一键安装-Windows.bat」会先装好 Node.js 和依赖，再跑它。
// 每一样都是「已经有就跳过」，重复跑没关系。装的东西都放在 template/.runtime/ 和 node_modules/ 里，不碰系统。
//
// 参数：
//   --whisper       语音识别（约 600 MB）不问直接装。AI 助手跑安装时没法当场问用户，先在对话里问过，用户同意再加这个参数跑一次
//   --no-whisper    不装语音识别，也不问
//
// 环境变量（一般用不到）：
//   THM_REGISTRY    npm 源（双击安装时自动选：官方源连不上就用 npmmirror）
//   THM_FORCE=1     电脑上有 ffmpeg 也再装一份到 .runtime/（测试用）
import {applyRuntimePath, npmSafe, root, runtime} from './env.mjs';
import {spawnSync} from 'node:child_process';
import {chmodSync, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import {Readable, Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {browserInfo, check, report} from './doctor.mjs';
import {fetchSfx, hasSfx} from './fetch-sfx.mjs';

const has = (cmd, args = ['-version']) => spawnSync(cmd, args, {stdio: 'ignore'}).status === 0;
const MIRROR = 'https://registry.npmmirror.com';
const step = (n, s) => console.log(`\n【${n}】${s}`);
const tty = process.stdin.isTTY && process.stdout.isTTY;
const argv = process.argv.slice(2);
const wantWhisper = argv.includes('--whisper'), noWhisper = argv.includes('--no-whisper');

// npm 源：双击安装时已经选好；单独跑就测一下官方源，连不上用国内镜像
const pickRegistry = async () => {
  if (process.env.THM_REGISTRY) return process.env.THM_REGISTRY;
  try { const r = await fetch('https://registry.npmjs.org/react', {method: 'HEAD', signal: AbortSignal.timeout(5000)}); if (r.ok) return 'https://registry.npmjs.org'; } catch {}
  return MIRROR;
};

// 下载：依次试几个地址，有进度，60 秒没动静就换下一个
const download = async (urls, dest, label) => {
  mkdirSync(path.dirname(dest), {recursive: true});
  for (const url of urls) {
    const host = new URL(url).host;
    const ctrl = new AbortController();
    let watchdog = setTimeout(() => ctrl.abort(), 30000);
    const part = `${dest}.part`;
    try {
      const res = await fetch(url, {signal: ctrl.signal, redirect: 'follow'});
      if (!res.ok || !res.body) throw new Error(`服务器回了 ${res.status}`);
      const total = Number(res.headers.get('content-length')) || 0;
      let got = 0, last = 0;
      const meter = new Transform({transform(chunk, _e, cb) {
        got += chunk.length;
        clearTimeout(watchdog); watchdog = setTimeout(() => ctrl.abort(), 60000);
        const now = Date.now();
        if (now - last > 1000) {
          last = now;
          const mb = (got / 1048576).toFixed(0), all = total ? ` / ${(total / 1048576).toFixed(0)} MB（${Math.floor(got / total * 100)}%）` : ' MB';
          if (process.stdout.isTTY) process.stdout.write(`\r  ${label}：${mb}${all}   `);
        }
        cb(null, chunk);
      }});
      await pipeline(Readable.fromWeb(res.body), meter, createWriteStream(part));
      clearTimeout(watchdog);
      if (total && got !== total) throw new Error('下载不完整');
      renameSync(part, dest);
      if (process.stdout.isTTY) process.stdout.write('\n');
      return url;
    } catch (e) {
      clearTimeout(watchdog);
      rmSync(part, {force: true});
      if (process.stdout.isTTY) process.stdout.write('\n');
      console.log(`  从 ${host} 下载没成功（${e.name === 'AbortError' ? '太久没动静' : e.message}），${url === urls.at(-1) ? '没有别的地址了' : '换一个地址'}`);
    }
  }
  return null;
};

const ask = async (q) => {
  if (!tty) return false;
  const rl = readline.createInterface({input: process.stdin, output: process.stdout});
  const a = (await rl.question(`${q}（输入 y 回车 = 要，直接回车 = 不要）：`)).trim().toLowerCase();
  rl.close();
  return a === 'y' || a === 'yes' || a === '要' || a === '是';
};

console.log('== talking-head-motion：把做口播动效要用的东西装齐 ==');
let registry = await pickRegistry();
console.log(`npm 源：${registry}`);
// 0. 模板依赖（npm install）：AI 助手直接跑 npm run setup 就行，不用先自己 npm install
if (!existsSync(path.join(root, 'node_modules/remotion'))) {
  step(0, '模板依赖（npm install）');
  console.log('  第一次要装几分钟，中间没有输出是正常的…');
  const r = npmSafe(['install', '--no-audit', '--no-fund'], {cwd: root, registry, label: 'npm install'});
  if (!r.ok || !existsSync(path.join(root, 'node_modules/remotion'))) {
    console.log('\n依赖没装上，后面的步骤做不了。按上面 npm 的原话处理，或者让用户双击仓库根目录的「一键安装」。');
    process.exit(1);
  }
  registry = r.registry || registry;
  console.log('  ✓ 装好了');
}
const problems = [];

// 1. ffmpeg
step(1, 'ffmpeg（剪辑、拼图要用）');
if (has('ffmpeg') && has('ffprobe') && !process.env.THM_FORCE) {
  console.log('  ✓ 已经有了');
} else {
  console.log('  这台电脑上没有，装一份到 template/.runtime/ffmpeg（约 50 MB，只给这个模板用）…');
  const dir = path.join(runtime, 'ffmpeg');
  mkdirSync(dir, {recursive: true});
  if (!existsSync(path.join(dir, 'package.json'))) writeFileSync(path.join(dir, 'package.json'), '{"name":"thm-runtime-ffmpeg","private":true}\n');
  const r = npmSafe(['install', '--no-audit', '--no-fund', '@ffmpeg-installer/ffmpeg@1.1.0', '@ffprobe-installer/ffprobe@2.1.2'], {cwd: dir, registry, label: '装 ffmpeg'});
  applyRuntimePath();
  if (r.ok && has('ffmpeg') && has('ffprobe')) console.log('  ✓ 装好了');
  else { console.log('  ✗ 没装上。可以自己装：macOS 用 brew install ffmpeg，Windows 用 winget install ffmpeg'); problems.push('ffmpeg'); }
}

// 2. 渲染用的浏览器（Remotion 默认从谷歌服务器下，国内常常下不动，所以先试国内镜像）
step(2, '渲染用的浏览器（出静帧、出成片要用）');
const b = browserInfo();
if ((process.env.REMOTION_BROWSER && existsSync(process.env.REMOTION_BROWSER)) || existsSync(b.exe)) {
  console.log('  ✓ 已经有了');
} else if (!b.version || b.plat === 'linux-arm64' || (process.platform === 'win32' && process.arch === 'arm64')) {
  console.log('  这台电脑的类型不在预下载范围里，第一次渲染时 Remotion 会自己下载。');
} else {
  const file = `chrome-headless-shell-${b.plat}.zip`;
  const zip = path.join(os.tmpdir(), `thm-${b.version}-${file}`);
  const got = await download([
    `https://cdn.npmmirror.com/binaries/chrome-for-testing/${b.version}/${b.plat}/${file}`,
    `https://storage.googleapis.com/chrome-for-testing-public/${b.version}/${b.plat}/${file}`,
  ], zip, `浏览器 ${b.version}`);
  if (got) {
    try {
      // 用系统自带的解压（macOS、Windows 10 以上的 tar 都认 zip）。Remotion 自带的 extract-zip 在新版 Node 上会卡住不动
      rmSync(b.folder, {recursive: true, force: true});
      mkdirSync(b.folder, {recursive: true});
      const x = process.platform === 'linux' ? spawnSync('unzip', ['-q', '-o', zip, '-d', b.folder], {encoding: 'utf8'}) : spawnSync('tar', ['-xf', zip, '-C', b.folder], {encoding: 'utf8'});
      if (x.status !== 0) throw new Error((x.stderr || x.error?.message || '').trim().slice(0, 200));
      if (process.platform !== 'win32') chmodSync(b.exe, 0o755);
      console.log(existsSync(b.exe) ? '  ✓ 装好了' : '  ✗ 解压后没找到浏览器程序');
      if (!existsSync(b.exe)) problems.push('浏览器');
    } catch (e) { console.log(`  ✗ 解压失败：${e.message}`); problems.push('浏览器'); }
    rmSync(zip, {force: true});
  } else {
    console.log('  ✗ 没下载下来。开代理后再双击一次「一键安装」；或者先不管，第一次渲染时 Remotion 会自己再下（要能访问谷歌）。');
    problems.push('浏览器');
  }
}

// 3. 音效
step(3, '音效文件');
if (hasSfx()) console.log('  ✓ 已经有了');
else {
  try { const f = fetchSfx({registry}); console.log(`  ✓ 下载了 ${f.length} 个音效到 public/sfx/`); }
  catch (e) { console.log(`  ✗ ${e.message}\n    之后可以单独跑 npm run sfx 再试`); problems.push('音效'); }
}

// 4. 语音识别（可选，只有 macOS + Homebrew 能自动装）
step(4, '语音识别（可选）');
const {findWhisper} = await import('./speech.mjs');
// 模型默认放 ~/.whisper-models/（几个项目共用）；写不进去（比如 AI 助手的权限只让改项目文件夹）就放 template/.runtime/
const modelDir = () => {
  const home = path.join(os.homedir(), '.whisper-models');
  try { mkdirSync(home, {recursive: true}); const probe = path.join(home, '.thm-probe'); writeFileSync(probe, ''); rmSync(probe); return home; }  // 真写一下：沙箱里权限位看着能写也可能被拦
  catch { const d = path.join(runtime, 'whisper-models'); mkdirSync(d, {recursive: true}); return d; }
};
if (findWhisper()) console.log('  ✓ 已经有了');
else if (noWhisper) console.log('  先不装（--no-whisper）。');
else {
  const brew = process.platform === 'darwin' && has('brew', ['--version']);
  if (!wantWhisper) {
    console.log('  没装。不装也能用：口播先自己剪好，用剪映识别出字幕、导出 .srt 交给它。');
    console.log('  装了的好处：能把没剪过的原始素材直接交给它，它自己识别、挑掉说错重来的句子。');
  }
  if (!brew) {
    console.log(process.platform === 'darwin' ? '  这台 Mac 没有 Homebrew，没法自动装，先跳过。想装的话，请用户先自己装好 Homebrew（https://brew.sh），再跑 npm run setup -- --whisper。' : '  Windows 先跳过，用剪映导出字幕的办法就行。');
  } else if (wantWhisper || await ask('  要装语音识别吗？要下载约 600 MB')) {
    let ok = has('whisper-cli', ['--help']);
    if (!ok) {
      console.log('  用 Homebrew 装 whisper-cpp…');
      spawnSync('brew', ['install', 'whisper-cpp'], {stdio: 'inherit'});
      ok = has('whisper-cli', ['--help']);
      if (!ok) console.log('  ✗ whisper-cpp 没装上。如果是 AI 助手在跑，可能是权限不让改系统目录：请用户自己打开「终端」跑 brew install whisper-cpp，再跑一次 npm run setup -- --whisper。');
    }
    if (ok && !findWhisper()) {
      const name = 'ggml-large-v3-turbo-q5_0.bin';
      const dir = modelDir();
      if (dir.startsWith(runtime)) console.log(`  主目录写不进去，模型放到 ${path.relative(root, dir)}/`);
      await download([`https://hf-mirror.com/ggerganov/whisper.cpp/resolve/main/${name}`, `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/${name}`], path.join(dir, name), '识别模型');
    }
    if (findWhisper()) console.log('  ✓ 装好了');
    else console.log('  ✗ 没装成，先用剪映导出字幕的办法');
  } else if (tty) {
    console.log('  好，先不装。以后想装：再双击一次「一键安装」，或者跑 npm run setup -- --whisper。');
  } else {
    console.log('  （不是在终端里跑的，没法当场问，先跳过。）');
    console.log('  如果你是 AI 助手：问用户要不要装（约 600 MB）。素材没剪过、想让它自动挑掉说错重来的句子，就要装。');
    console.log('  用户说要，就跑：npm run setup -- --whisper');
  }
}

// 自检
console.log('\n== 自检 ==');
const {text, ready} = report(await check());
console.log(text);
if (ready) {
  console.log([
    '',
    '接下来：',
    '  1. 把拍好的口播放到 template/public/talk.mp4（还没剪的原始素材放进 template/raw/）',
    '  2. 打开你的 AI（Claude Code、DeepSeek Harness、Codex……），选这个文件夹，跟它说：',
    '     「先读根目录的 AGENTS.md，照着做，把我的口播做成短视频。」',
    '  它会一步步问你要做哪些部分、横屏还是竖屏、挑哪种风格，你点选就行。',
  ].join('\n'));
}
process.exit(ready ? 0 : 1);
