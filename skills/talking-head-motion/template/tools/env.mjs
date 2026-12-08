// 让所有工具都能找到「一键安装」装进 .runtime/ 的 ffmpeg、ffprobe。
// 电脑上本来就装了 ffmpeg 的，用系统自己的；没装的，用 .runtime/ 里的。
// 用到 ffmpeg 的工具在第一行 import './env.mjs' 就行。
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync} from 'node:fs';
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

// 跑 npm。Windows 上 npm 是 npm.cmd，要经过 shell；拼成一整条命令（带空格的参数加引号，比如用户名里有空格的缓存路径），免得新版 Node 报安全提醒
export const npm = (args, opts = {}) => isWin
  ? spawnSync(['npm.cmd', ...args.map((a) => (/\s/.test(a) ? `"${a}"` : a))].join(' '), {shell: true, ...opts})
  : spawnSync('npm', args, opts);

export const MIRROR = 'https://registry.npmmirror.com';
const NET = /ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ENETUNREACH|socket hang up|network|fetch failed|request to .* failed/i;
const PERM = /EACCES|EPERM|root-owned|cache folder contains/i;

// 跑 npm，出了常见的问题自己换办法再试，失败了把 npm 的原话打出来：
//   · 连不上官方源（国内常见）→ 换 npmmirror 国内镜像
//   · ~/.npm 写不进去（AI 助手的沙箱里常见；npm 会误报成「缓存里有 root 的文件，请 sudo chown」）→ 缓存改放 template/.runtime/npm-cache
// 返回 {ok, out, registry}
export const npmSafe = (args, {cwd = root, registry = process.env.THM_REGISTRY, label = 'npm'} = {}) => {
  let reg = registry, cache = null;
  const tried = [];
  for (let round = 0; round < 4; round++) {
    const full = [...args, '--fetch-timeout=60000', '--fetch-retries=1', '--loglevel=error',
      ...(reg ? ['--registry', reg] : []), ...(cache ? ['--cache', cache] : [])];
    const r = npm(full, {cwd, encoding: 'utf8', maxBuffer: 1 << 26});
    const out = `${r.stdout || ''}\n${r.stderr || ''}${r.error ? '\n' + r.error.message : ''}`.trim();
    if (r.status === 0) return {ok: true, out, registry: reg};
    tried.push(`${reg || '默认源'}${cache ? ' + 项目内缓存' : ''}`);
    if (PERM.test(out) && !cache) {
      cache = path.join(runtime, 'npm-cache'); mkdirSync(cache, {recursive: true});
      console.log(`  ${label}：~/.npm 写不进去（权限不够，不用 sudo），缓存改放到 .runtime/npm-cache 再试…`);
      continue;
    }
    if (NET.test(out) && reg !== MIRROR) {
      reg = MIRROR;
      console.log(`  ${label}：连不上 npm 源，换国内镜像 ${MIRROR} 再试…`);
      continue;
    }
    console.log(`  ${label} 没成功（试过：${tried.join('；')}）。npm 的原话：`);
    console.log(out.split('\n').filter(Boolean).slice(-15).map((l) => '    ' + l).join('\n'));
    return {ok: false, out, registry: reg};
  }
  return {ok: false, out: '', registry: reg};
};
