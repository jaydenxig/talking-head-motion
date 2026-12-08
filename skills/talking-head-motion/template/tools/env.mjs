// 让所有工具都能找到「一键安装」装进 .runtime/ 的 ffmpeg、ffprobe。
// 电脑上本来就装了 ffmpeg 的，用系统自己的；没装的，用 .runtime/ 里的。
// 用到 ffmpeg 的工具在第一行 import './env.mjs' 就行。
import {spawnSync} from 'node:child_process';
import {existsSync, readdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const runtime = path.join(root, '.runtime');
export const isWin = process.platform === 'win32';

// .runtime/ffmpeg 是用 npm 装的 @ffmpeg-installer / @ffprobe-installer，二进制在各自的平台包里
const platformDirs = () => {
  const out = [];
  for (const scope of ['@ffmpeg-installer', '@ffprobe-installer']) {
    const dir = path.join(runtime, 'ffmpeg/node_modules', scope);
    if (!existsSync(dir)) continue;
    for (const d of readdirSync(dir)) {
      if (d === 'ffmpeg' || d === 'ffprobe') continue;
      out.push(path.join(dir, d));
    }
  }
  return out;
};

export const runtimeBinDirs = () => {
  return platformDirs().filter((d) => existsSync(d));
};

// 放在系统 PATH 后面：系统装了的优先用系统的。装完新东西可以再调一次
export const applyRuntimePath = () => {
  const extra = runtimeBinDirs();
  const key = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
  const cur = (process.env[key] || '').split(path.delimiter);
  process.env[key] = [...cur, ...extra.filter((d) => !cur.includes(d))].join(path.delimiter);
};
applyRuntimePath();

// 跑 npm。Windows 上 npm 是 npm.cmd，要经过 shell；拼成一整条命令（参数里不能有空格），免得新版 Node 报安全提醒
export const npm = (args, opts = {}) => isWin
  ? spawnSync(['npm.cmd', ...args].join(' '), {shell: true, ...opts})
  : spawnSync('npm', args, opts);
