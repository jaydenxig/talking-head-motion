// 下载模板用到的真实录音音效到 public/sfx/（npm run sfx）。
// 音效来自 Pixabay（Pixabay Content License），这里不直接转存，而是从 HyperFrames 的 npm 包里取出来用。
// 想换成自己的音效：把同名 mp3 放进 public/sfx/，或改 src/sfx.js 里的 SOUND 表。
// 用 Node 写是为了 Windows 也能跑（以前是 bash 脚本）。
import {spawnSync} from 'node:child_process';
import {npmSafe} from './env.mjs';
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VER = '0.8.171';
const INNER = 'package/dist/skills/media-use/audio/assets/sfx';

export const fetchSfx = ({registry = process.env.THM_REGISTRY} = {}) => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'thm-sfx-'));
  try {
    // 连不上官方源会自动换国内镜像；失败时把 npm 的原话打出来
    const p = npmSafe(['pack', `hyperframes@${VER}`], {cwd: tmp, registry, label: '下载音效包'});
    const tgz = readdirSync(tmp).find((f) => f.endsWith('.tgz'));
    if (!p.ok || !tgz) throw new Error('下载音效包失败（原因见上面 npm 的原话）。也可以指定源再试：THM_REGISTRY=https://registry.npmmirror.com npm run sfx');
    // tar 在 macOS、Linux 和 Windows 10 以上都自带；用相对路径，避开 Windows 盘符的问题
    const t = spawnSync('tar', ['-xzf', tgz, INNER], {cwd: tmp, encoding: 'utf8'});
    if (t.status !== 0) throw new Error(`解压音效包失败：${(t.stderr || t.error?.message || '').trim().slice(0, 300)}`);
    const src = path.join(tmp, INNER);
    const dest = path.join(root, 'public/sfx');
    mkdirSync(dest, {recursive: true});
    const files = readdirSync(src).filter((f) => f.endsWith('.mp3'));
    files.forEach((f) => copyFileSync(path.join(src, f), path.join(dest, f)));
    return files;
  } finally {
    rmSync(tmp, {recursive: true, force: true});
  }
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const files = fetchSfx();
    console.log(`音效已放到 public/sfx/（${files.length} 个）：\n${files.join('\n')}`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}

export const hasSfx = () => { const d = path.join(root, 'public/sfx'); return existsSync(d) && readdirSync(d).some((f) => f.endsWith('.mp3')); };
