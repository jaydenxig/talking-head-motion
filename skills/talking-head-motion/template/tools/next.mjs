// 「下一步」：看看这期做到哪了，只告诉你现在该做的那一件事。
// 不知道该干什么的时候就跑它；做完一步再跑一次。前一步没过关，不会放你去下一步。
//
// 用法：
//   node tools/next.mjs                # npm run next
//   node tools/next.mjs --quick        # npm run quick：极速模式（跳过模块/风格/素材三道繁琐确认，用默认推荐配置直接往下跑）
//   node tools/next.mjs --ok <步骤>    # 需要用户点头的步骤，用户确认后记一笔：takes / modules / text / style / assets / storyboard
//   node tools/next.mjs --undo <步骤>  # 撤销某一步的确认
//   node tools/next.mjs --reset        # 新的一期：清掉所有确认记录
import './env.mjs';  // 找得到「一键安装」装进 .runtime/ 的 ffmpeg
import {spawnSync} from 'node:child_process';
import {existsSync, readFileSync, readdirSync, statSync, writeFileSync, rmSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {runLint} from './lint.mjs';
import {findWhisper} from './speech.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const stateFile = path.join(root, '.progress.json');
const CONFIRM = {takes: '留哪些句子、气口松紧、要不要加速', modules: '要做哪些部分、横屏还是竖屏', text: '字幕文字（错字、关键词）', style: '风格', assets: '素材够不够、缺的怎么办', storyboard: '分镜表'};
const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : {ok: {}};
const save = () => writeFileSync(stateFile, JSON.stringify(state, null, 2));
const argOf = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : null; };

if (process.argv.includes('--reset')) { rmSync(stateFile, {force: true}); console.log('已清掉确认记录。'); process.exit(0); }
if (process.argv.includes('--quick')) {
  const now = new Date().toISOString();
  ['modules', 'style', 'assets'].forEach((k) => { state.ok[k] = state.ok[k] || now; });
  state.quick = true;  // 量完口播后按原片方向定横竖屏（见下面「极速模式定横竖屏」）
  save();
  console.log('已开启极速模式：沿用 config.js 当前模块与风格，跳过繁琐选择题，直接推进到时间轴/写分镜。\n');
}
for (const [flag, val] of [['ok', true], ['undo', false]]) {
  const step = argOf(flag);
  if (!step) continue;
  if (step === 'placeholder') { if (val) state.placeholderOk = true; else delete state.placeholderOk; save(); console.log(val ? '记下了：先用占位视频试效果。换成真的口播后会重新从量一量开始。\n' : '已撤销。\n'); continue; }
  if (!CONFIRM[step]) { console.error(`没有「${step}」这一步。可以写：${Object.keys(CONFIRM).join(' / ')}`); process.exit(1); }
  if (val) state.ok[step] = new Date().toISOString(); else delete state.ok[step];
  save();
  console.log(val ? `记下了：用户已确认「${CONFIRM[step]}」。\n` : `已撤销「${CONFIRM[step]}」的确认。\n`);
}

const load = async (f) => import(pathToFileURL(path.join(root, f)).href + `?t=${Date.now()}`);
const has = (cmd) => spawnSync(cmd, ['-version'], {stdio: 'ignore'}).status === 0;
// 语音识别没装时，给 AI 助手的话：先问用户，别自己决定下 600 MB
const canAutoWhisper = () => process.platform === 'darwin' && spawnSync('brew', ['--version'], {stdio: 'ignore'}).status === 0;
const noWhisperTodo = (noInstall) => [
  '这台电脑还没装语音识别（whisper.cpp）。先问用户选哪条路，不要替用户决定：',
  canAutoWhisper()
    ? '  · 装（约 600 MB，几分钟）：用户同意后跑 npm run setup -- --whisper，装好再跑 npm run next'
    : `  · 装：${process.platform === 'darwin' ? '这台 Mac 没有 Homebrew，要用户先装好 Homebrew（https://brew.sh），再跑 npm run setup -- --whisper' : 'Windows 没法自动装，见 template/README.md'}`,
  `  · 不装：${noInstall}`,
];
const mtime = (f) => (existsSync(path.join(root, f)) ? statSync(path.join(root, f)).mtimeMs : 0);
const read = (f) => (existsSync(path.join(root, f)) ? readFileSync(path.join(root, f), 'utf8') : '');
const {CONFIG} = await load('src/config.js');
const {MEASURED} = await load('src/measured.js');
const talk = path.join(root, 'public', CONFIG.talk);
const sig = existsSync(talk) ? `${statSync(talk).size}-${Math.round(statSync(talk).mtimeMs)}` : '';
// 口播还是 make-placeholder.py 生成的占位视频吗（它会留一个 .placeholder.json 记号，记着当时的文件大小）
const isPlaceholder = () => { try { return existsSync(talk) && JSON.parse(readFileSync(`${talk}.placeholder.json`, 'utf8')).size === statSync(talk).size; } catch { return false; } };
const demoSentences = read('src/sentences.js').includes('这份是演示内容');
const demoShots = read('src/shots.js').includes('这份是演示内容');
const sen = await load('src/sentences.js');
const lint = await runLint().catch((e) => ({errors: [{where: '程序', msg: `检查器跑不起来：${e.message}`}], warns: []}));
const M = CONFIG.modules || {};
const landscapeSrc = MEASURED.talk ? MEASURED.talk.width >= MEASURED.talk.height : null;

// 极速模式定横竖屏：跳过了「横屏还是竖屏」这道题，就按原片方向来（竖着拍的做竖屏，横着拍的做横屏），
// 不然会沿用 config.js 里默认的横屏，竖拍的人被放大裁切、画面发虚。每条口播只自动定一次，之后用户手改 config.js 不会被改回去。
if (state.quick && landscapeSrc !== null && MEASURED.talk.sig === sig && state.quickOrient !== sig) {
  const want = landscapeSrc ? 'landscape' : 'portrait';
  const cfgFile = path.join(root, 'src/config.js');
  const src = readFileSync(cfgFile, 'utf8');
  const re = /(\borientation:\s*)'(landscape|portrait)'/;
  if (re.test(src)) {
    if (CONFIG.orientation !== want) {
      writeFileSync(cfgFile, src.replace(re, `$1'${want}'`));
      CONFIG.orientation = want;
    }
    console.log(`极速模式：原片是${landscapeSrc ? '横' : '竖'}着拍的，成片做${landscapeSrc ? '横屏（16:9）' : `竖屏（9:16，${({pip: '小头像 + 满屏图卡', split: '上图下人', float: '人全屏 + 浮卡'})[CONFIG.portraitLayout || 'pip'] || CONFIG.portraitLayout}）`}。想换就改 src/config.js 的 orientation 和 portraitLayout。\n`);
  } else {
    console.log(`极速模式：原片是${landscapeSrc ? '横' : '竖'}着拍的，但 src/config.js 里没找到 orientation 这一行，没法自动改，请手动写成 orientation: '${want}'。\n`);
  }
  state.quickOrient = sig;
  save();
}

// 原始素材：raw/ 下有没剪过的口播，就先走「识别 → 挑句子 → 剪」三步；口播已经剪好直接放 public/ 的，跳过这三步
const rawDir = path.join(root, 'raw');
const rawVideos = existsSync(rawDir) ? readdirSync(rawDir).filter((f) => /\.(mp4|mov|m4v|webm|mkv)$/i.test(f)) : [];
const takes = await load('src/takes.js');
const fromRaw = rawVideos.length > 0 || takes.TAKES.length > 0;
const takesFresh = takes.CLIPS.length > 0 && takes.CLIPS.every((c) => { const f = path.join(rawDir, c.file); return existsSync(f) && `${statSync(f).size}-${Math.round(statSync(f).mtimeMs)}` === c.sig; });
const nKeep = takes.TAKES.filter((t) => t.keep).length, nDrop = takes.TAKES.length - nKeep;
const rawSteps = !fromRaw ? [] : [
  {name: '识别原始素材', done: () => takesFresh, todo: () => !findWhisper() ? noWhisperTodo(`请用户自己把口播剪好（剪映就行），连同剪映导出的 .srt 一起给你；用 npm run find 找到剪好的那条，npm run use -- 编号 --cut，再跑 npm run next`) : [
    takes.TAKES.length ? 'raw/ 下的素材换过了，要重新识别。跑：npm run raw -- --force' : '跑：npm run raw（有专有名词就带上：npm run raw -- --vocab "Muse,Claude"）',
    '它把 raw/ 下没剪过的口播逐句识别出来、编上号（R001、R002…），写进 src/takes.js，并先标出疑似「说错重来」的句子。',
    '另外录的声音也放在 raw/ 的话，它会按波形自动对齐，剪的时候替换手机的声音。',
  ]},
  {name: '挑要留的句子', confirm: 'takes', done: () => !!state.ok.takes, todo: () => [
    `通读 src/takes.js（${takes.TAKES.length} 句，程序先标了 ${nDrop} 句不要）。规则见 references/cutting.md，要点：`,
    '  · 带 why 的是程序标的疑似重讲，逐条核对，标错了改回 keep: true',
    '  · 再找程序认不出来的：说到一半停下、换了个说法重来的（前一遍没说完）；和内容无关的话（「好，开始」「再来一遍」）',
    '  · 同样的话说了几遍，留最后完整的那一遍；带 note 的句子看一眼',
    '  · 只改 keep 和 text，不动 id / clip / from / to，不增删行',
    '然后问用户两件事，写进 src/config.js 的 cut：气口留多长（pause：tight 紧 / loose 松 / keep 原样）、要不要加速（speed；npm run raw 的输出里有语速和建议）。',
    '可以先跑 npm run cut -- --dry 看会剪成多长。把「去掉了哪几句」告诉用户，他同意后跑：npm run next -- --ok takes',
  ]},
  {name: '剪口播', done: () => { const c = {pause: 'tight', speed: 1, loudness: -14, ...(CONFIG.cut || {})}; return existsSync(talk) && !!state.cut && state.cut.key === JSON.stringify([c.pause, c.speed, c.loudness]) && mtime('src/takes.js') <= Date.parse(state.cut.at) + 1000; }, todo: () => [
    state.cut ? '剪过之后又改了 src/takes.js 或 config.js 里的 cut 设置，要重新剪。' : null,
    '跑：npm run cut',
    '它按留下来的句子把素材剪成 public/ 下的口播（去掉不要的句子、收紧气口、换声音、加速、统一响度），句子时间轴也一起写好。',
    '剪完看它的验收报告：提示「可能切到字」的地方要听一下。每一段对应原片哪里见 out/剪辑表.md。',
  ]},
];

// 每一步：done = 过关了没有；todo = 没过关时要做什么
const steps = [
  {name: '环境', done: () => has('ffmpeg') && has('ffprobe') && existsSync(path.join(root, 'node_modules/remotion')), todo: () => [
    '还没装齐。最省事：让用户双击仓库根目录的「一键安装-Mac.command」或「一键安装-Windows.bat」。',
    '你自己装的话：跑 npm run setup。它会先 npm install（连不上官方源自动换国内镜像；~/.npm 没权限就把缓存放到项目里，不要 sudo），再装 ffmpeg、渲染用的浏览器、音效，最后自检。',
    '装不上时把它打出来的 npm 原话告诉用户，不要自己猜原因。',
  ]},
  ...rawSteps,
  {name: '口播素材', done: () => existsSync(talk) && (!isPlaceholder() || !!state.placeholderOk), todo: () => [
    ...(isPlaceholder() ? [
      `public/${CONFIG.talk} 现在是 make-placeholder.py 生成的占位视频（卡通人、没有声音），只能用来试效果。`,
      '要做真的片子：照下面换成真的口播（npm run use 会把占位的挪到一边，不删）。',
      '用户就是想先拿占位视频试一遍效果：跑 npm run next -- --ok placeholder，再往下走。',
      '',
    ] : []),
    '问用户要剪哪条。不要让用户发完整路径，也不用让用户把视频传进对话框（几百 MB 传不上去）：',
    '  1. 跑 npm run find，它在下载、桌面、影片、文稿里找最近的视频，编上号列出来（横竖、时长、大小、什么时候的）。',
    '     用户说了大概的名字或文件夹（「桌面上第二十二期那个」），就 npm run find -- 第二十二期；在外接硬盘上就 npm run find -- --in 那个文件夹',
    '  2. 让用户挑一条，再问这条剪过没有：',
    '     · 没剪过、是原始素材（有说错重来的）：npm run use -- 编号（分几段就按顺序写几个编号；清单里提示同一文件夹有录音、用户说是另外录的声音，就加 --with-audio）',
    '     · 已经剪好了：npm run use -- 编号 --cut（苹果手机拍的 HEVC 会自动转成能渲染的格式）',
    '  用户给了截图或者路径，也一样：从截图里认出文件名，npm run find -- 文件名；有路径就 npm run use -- 路径',
    '还没有素材、只想先试效果：python3 tools/make-placeholder.py public/talk.mp4（竖屏加 --portrait）',
  ]},
  {name: '量一量口播', done: () => MEASURED.talk && MEASURED.talk.sig === sig, todo: () => [
    '跑：npm run measure',
    '它会量出口播是横是竖、多长、脸在哪。头像取哪块、横竖怎么裁都按量出来的算，不用自己估。',
  ]},
  {name: '问用户：做哪些部分、横屏还是竖屏', confirm: 'modules', done: () => !!state.ok.modules, todo: () => [
    '照 SKILL.md「第 0 步」问用户：全部都要还是自己挑；横屏还是竖屏' + (landscapeSrc === null ? '' : `（原片是${landscapeSrc ? '横' : '竖'}着拍的，建议成片也做${landscapeSrc ? '横屏' : '竖屏'}；反过来要放大裁切，容易发虚）`) + '。',
    '把结果写进 src/config.js 的 modules 和 orientation（竖屏还要选 portraitLayout）。',
    '用户选好以后跑：npm run next -- --ok modules',
  ]},
  {name: '音效文件', done: () => !M.sfx || existsSync(path.join(root, 'public/sfx')), todo: () => ['跑：npm run sfx']},
  {name: '句子时间轴', done: () => !demoSentences && MEASURED.talk && Math.abs((sen.DURATION || 0) - MEASURED.talk.duration) < 0.3, todo: () => !findWhisper() ? noWhisperTodo('请用户用剪映识别这条口播、导出 .srt 给你，跑 npm run timeline -- --srt 字幕.srt') : [
    demoSentences ? '跑：npm run timeline' : '口播换过了，句子要重新识别。跑：npm run timeline -- --force',
    '有专有名词（产品名、人名）就带上，识别更准：npm run timeline -- --vocab "Muse,Claude"',
    '它把口播里的每句话识别出来、编上号（S01、S02…）。后面的分镜表按编号指句子，不用写秒数。',
  ]},
  {name: '对稿：改错字、标关键词', confirm: 'text', done: () => !!state.ok.text, todo: () => [
    '打开 src/sentences.js，只改每一行的 text：',
    '  · 对照用户给的口播稿改掉识别错的字（产品名、人名最容易错）',
    '  · 每句给最多 1–2 个关键词加 [方括号]：核心概念、产品名、数字',
    '  · 英文词后面补中文：take over（接管）',
    '  · 不要改 id / from / to，不要增删行',
    '然后跑 npm run srt，把 out/subtitles.srt 交给用户过一遍错字（字幕烧进画面以后就改不了了）。',
    '用户说没问题了，跑：npm run next -- --ok text',
  ]},
  {name: '选风格', confirm: 'style', done: () => !!state.ok.style, todo: () => [
    '照 SKILL.md「第 1–3 步」：判断内容类型 → 出风格样板（node tools/make-samples.mjs --category <类型>' + (CONFIG.orientation === 'portrait' ? ' --portrait' : '') + '）→ 用户挑选或混搭 → 写进 src/config.js 的 style。',
    '用户以前定过风格卡，就直接照风格卡写 config.js，不用再出样板。',
    '定好以后跑：npm run next -- --ok style',
  ]},
  {name: '对素材：哪些话缺画面', confirm: 'assets', done: () => !!state.ok.assets, todo: () => [
    '跑：npm run needs（出 out/素材清单.md：哪些句子在讲具体操作或具体东西、最好有什么画面）。',
    '对照 public/ 里已有的截图和录屏，把表里「现在有没有」「怎么办」两栏填上。',
    '把表发给用户，问缺的能不能补（截图或录屏放进 public/）。补了就再跑 npm run measure。',
    '补不了的：讲动作的用动作卡演（对话 chat / 流程 flow / 文档 doc，会标「示意」），不要退成文字清单；实在没什么可演的才不配。',
    '用户答复以后跑：npm run next -- --ok assets',
  ]},
  {name: '写分镜表', done: () => !demoShots && lint.errors.length === 0, todo: () => (demoShots ? [
    '照 references/storyboard.md 写 src/shots.js：每一镜写它对应哪几句话（say）、画面状态（state）、放什么卡（card / overlay）。',
    '卡片菜单（有哪些卡、每种填什么、怎么写）：npm run cards',
    '每句话都要归到一镜；不用写秒数。用到了 focus（框重点）就跑一次 npm run measure。',
    '写完跑：npm run check',
  ] : [
    `分镜表还有 ${lint.errors.length} 个错误，前几个：`,
    ...lint.errors.slice(0, 4).map((e) => `  ✗ ${e.where}：${e.msg}`),
    lint.errors.some((e) => /npm run measure/.test(e.msg)) ? '跑 npm run measure（让它去找要框的字），再跑 npm run check 看全部。' : '跑 npm run check 看全部，照提示改。',
  ])},
  {name: '用户确认分镜', confirm: 'storyboard', done: () => !!state.ok.storyboard, todo: () => [
    '跑：npm run storyboard（出 out/分镜表.md）和 npm run stills（出每一镜的静帧和 out/stills/总览.jpg）。',
    '读 out/分镜表.md 末尾「截图里露出来的字」：逐条核对每张截图露出来的是不是这一镜在讲的事。不相干的消息混在里面，就把 crop 收小。',
    lint.warns.length ? `检查器还有 ${lint.warns.length} 条提醒（npm run check 能看到），能改的先改掉，不改的在发给用户时说明原因。` : null,
    '把分镜表和总览图发给用户，让他用大白话说「第几镜换成什么」；按他说的改 src/shots.js，改完重跑 check / storyboard / stills。',
    '用户点头以后跑：npm run next -- --ok storyboard',
  ]},
  {name: '渲染成片', done: () => mtime('out/talk.mp4') > Math.max(mtime('src/shots.js'), mtime('src/sentences.js'), mtime('src/config.js'), mtime('src/measured.js')), todo: () => [
    state.ok.storyboard && mtime('src/shots.js') > Date.parse(state.ok.storyboard) ? '注意：分镜表在用户确认之后又改过。改动大的话先让用户再看一眼。' : null,
    '跑：npm run render（成片在 out/talk.mp4），再跑 npm run srt（字幕文件在 out/subtitles.srt）。',
  ]},
];

let current = -1;
const lines = ['这期的进度：'];
steps.forEach((s, i) => {
  const ok = current < 0 && s.done();
  if (!ok && current < 0) current = i;
  lines.push(` ${ok ? '✓' : current === i ? '→' : ' '} ${String(i + 1).padStart(2)}. ${s.name}`);
});
console.log(lines.join('\n'));
if (current < 0) {
  console.log('\n全部做完了。把 out/talk.mp4 和 out/subtitles.srt 交给用户，说清楚：做了什么、哪里拿不准要他定。');
  console.log('然后照 SKILL.md「每期结束后」，把他这期提的修改记下来。下一期开始前跑 npm run next -- --reset。');
} else {
  console.log(`\n现在该做：${steps[current].name}`);
  steps[current].todo().filter(Boolean).forEach((t) => console.log(`  ${t}`));
  console.log('\n做完再跑一次 npm run next。');
}
