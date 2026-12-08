// 风格库。一套风格 = 几个可以单独替换的「零件」：
//   palette 配色 · bg 背景 · font 字体 · card 卡片外观 · avatar 头像形状 · motion 动效 · sfx 音效包 · subtitle 字幕样式
// 用户可以整套选，也可以混搭：颜色要 A、字体要 B、头像要 C（见 config.js 的 style）。

export const FONTS = {
  sans: {name: '黑体（思源黑体）', title: '"Noto Sans SC"', titleWeight: 900, body: '"Noto Sans SC"', sub: '"Noto Sans SC"', subWeight: 900},
  serif: {name: '宋体（思源宋体）', title: '"Noto Serif SC"', titleWeight: 900, body: '"Noto Sans SC"', sub: '"Noto Serif SC"', subWeight: 900},
  kuaile: {name: '圆润可爱（站酷快乐体）', title: '"ZCOOL KuaiLe"', titleWeight: 400, body: '"Noto Sans SC"', sub: '"ZCOOL KuaiLe"', subWeight: 400},
  brush: {name: '毛笔（马善政楷书）', title: '"Ma Shan Zheng"', titleWeight: 400, body: '"Noto Sans SC"', sub: '"Ma Shan Zheng"', subWeight: 400},
  xiaowei: {name: '文艺（站酷小薇）', title: '"ZCOOL XiaoWei"', titleWeight: 400, body: '"Noto Sans SC"', sub: '"Noto Sans SC"', subWeight: 700},
  qingke: {name: '方正粗标题（站酷庆科黄油体）', title: '"ZCOOL QingKe HuangYou"', titleWeight: 400, body: '"Noto Sans SC"', sub: '"ZCOOL QingKe HuangYou"', subWeight: 400},
};
export const MONO = '"JetBrains Mono", ui-monospace, Menlo, monospace';

export const AVATARS = {
  circle: {name: '圆形', w: 200, h: 200, radius: '50%'},
  rounded: {name: '圆角方形', w: 200, h: 200, radius: 36},
  square: {name: '正方形（直角）', w: 200, h: 200, radius: 0},
  oval: {name: '竖椭圆', w: 180, h: 230, radius: '50%'},
}

// 进场动作：p 从 0 到 1
export const MOTIONS = {
  spring: {name: '弹出（轻微回弹）', spring: {damping: 15, stiffness: 170}, enter: (p) => `translateY(${(1 - p) * 40}px) scale(${0.92 + 0.08 * p})`},
  smooth: {name: '平滑上浮（无回弹）', spring: {damping: 200, stiffness: 90}, enter: (p) => `translateY(${(1 - p) * 30}px)`},
  bouncy: {name: '俏皮弹跳（带一点旋转）', spring: {damping: 9, stiffness: 200}, enter: (p) => `translateY(${(1 - p) * 60}px) rotate(${(1 - p) * -6}deg) scale(${0.85 + 0.15 * p})`},
  snap: {name: '利落滑入（从左侧）', spring: {damping: 22, stiffness: 260}, enter: (p) => `translateX(${(1 - p) * -80}px)`},
  kick: {name: '推镜冲击（Zoom Kick）', spring: {damping: 12, stiffness: 240}, enter: (p) => `scale(${1.18 - 0.18 * p}) translateY(${(1 - p) * -18}px)`},
  whip: {name: '甩镜切入（Whip Pan）', spring: {damping: 14, stiffness: 280}, enter: (p) => `translateX(${(1 - p) * 180}px) skewX(${(1 - p) * -12}deg) scale(${0.92 + 0.08 * p})`},
};

// 音效包：同一种动作永远配同一个声音。文件见 tools/fetch-sfx.mjs
// tail：每个音效最多放多久（秒），后面淡出截掉。口播底下的音效要短、要干——拖着回音的「叮——」会盖在下一句话上。
export const SFX_PACKS = {
  dry: {name: '干脆利落', tail: 0.45, enterGraphics: 'whoosh-short.mp3', cardAppear: 'key-press.mp3', item: 'click-soft.mp3', highlight: 'click.mp3', payoff: 'pop.mp3', overlay: 'click-soft.mp3'},
  crisp: {name: '清脆 UI', enterGraphics: 'whoosh-short.mp3', cardAppear: 'pop.mp3', item: 'click-soft.mp3', highlight: 'click.mp3', payoff: 'ping.mp3', overlay: 'pop.mp3'},
  soft: {name: '柔和温暖', enterGraphics: 'whoosh-short.mp3', cardAppear: 'click-soft.mp3', item: 'click-soft.mp3', highlight: 'sparkle.mp3', payoff: 'chime.mp3', overlay: 'click-soft.mp3'},
  tech: {name: '科技电子', enterGraphics: 'glitch-3.mp3', cardAppear: 'key-press.mp3', item: 'key-press.mp3', highlight: 'click.mp3', payoff: 'notification.mp3', overlay: 'key-press.mp3'},
  none: {name: '不要音效'},
};

export const BACKGROUNDS = {
  topo: '流体等高线地形波纹',
  isometric: '3D 等距立体几何舞台',
  network: '科技拓扑网络 + HUD 雷达刻度',
  editorial: '潮流杂志巨字水印 + 半调网点',
  ambient: '实拍虚化（口播环境光铺底）',
  perspective: '3D 透视网格 + 流动光束',
  aurora: '电影级极光流体',
  studio: '实体纸纹 + 自然窗影光斑',
  grid: '立体微网格',
  darkgrid: '深空网格',
  scan: '终端扫描线',
  blobs: '柔光漫射',
  paper: '复古纸张',
  chalk: '黑板粉笔',
  lined: '笔记本横线',
  plain: '极简暗角',
  darkglow: '深邃聚光',
  sunset: '落日流霞',
};

export const CARDS = {
  clean: '白卡', glass: '半透明玻璃', terminal: '发光描边', soft: '大圆角柔和', paper: '纸片加胶带',
  sticker: '粗描边贴纸', editorial: '杂志顶线', chalk: '粉笔虚线', note: '侧边色条',
};

export const SUBTITLES = {
  stroke: {name: '白字描边'},
  box: {name: '色块底'},
  shadow: {name: '白字投影'},
  soft: {name: '细字软描边（不挤）'},
  band: {name: '通栏底条（中间深两侧淡）'},
  kinetic: {name: '逐词高亮（动态弹出）'},
};

// 内容类型。AI 听完口播后先判断属于哪一类，再出这一类的 3 套风格（可以再加 1 套别的类当对照）。
export const CATEGORIES = {
  tech: '科技 / AI / 数码',
  life: '生活 / vlog / 个人成长',
  family: '家庭 / 亲子 / 宠物',
  knowledge: '知识 / 教育 / 读书',
  business: '商业 / 财经 / 职场',
  travel: '美食 / 旅行 / 户外',
};

// 每套风格：p 是配色。dark=true 表示深色底。
export const STYLES = {
  'tech-1': {name: '白底蓝光·立体几何', category: 'tech', bg: 'isometric', font: 'sans', card: 'clean', avatar: 'circle', motion: 'spring', sfx: 'dry', subtitle: 'stroke',
    p: {bg: '#EEF2F8', line: 'rgba(30,60,120,.08)', glowA: 'rgba(56,120,255,.34)', glowB: 'rgba(20,190,235,.26)', ink: '#14181F', sub: '#5A6475', accent: '#2F6BFF', accent2: '#16B5E8', card: '#FFFFFF', keyword: '#4DB5FF'}},
  'tech-2': {name: '暗夜霓虹·拓扑网络', category: 'tech', bg: 'network', font: 'qingke', card: 'glass', avatar: 'rounded', motion: 'kick', sfx: 'tech', subtitle: 'kinetic',
    p: {dark: true, bg: '#090B16', line: 'rgba(120,140,255,.14)', glowA: 'rgba(138,76,255,.55)', glowB: 'rgba(0,224,255,.42)', ink: '#F2F4FF', sub: '#9AA3C7', accent: '#8B5CFF', accent2: '#00E0FF', card: 'rgba(20,24,44,.68)', keyword: '#00E0FF'}},
  'tech-3': {name: '终端极客', category: 'tech', bg: 'perspective', font: 'sans', card: 'terminal', avatar: 'square', motion: 'snap', sfx: 'tech', subtitle: 'box',
    p: {dark: true, bg: '#070E0A', line: 'rgba(43,255,136,.22)', glowA: 'rgba(40,255,140,.34)', glowB: 'rgba(160,255,60,.20)', ink: '#D9FFE8', sub: '#6FAF8A', accent: '#2BFF88', accent2: '#B6FF3B', card: 'rgba(12,24,18,.82)', keyword: '#2BFF88'}},

  'life-1': {name: '实拍虚化·薄荷', category: 'life', bg: 'ambient', font: 'xiaowei', card: 'soft', avatar: 'circle', motion: 'smooth', sfx: 'soft', subtitle: 'shadow',
    p: {bg: '#EAF5F0', line: 'rgba(0,0,0,0)', glowA: 'rgba(70,200,165,.42)', glowB: 'rgba(255,195,145,.34)', ink: '#1C3831', sub: '#54736A', accent: '#209E77', accent2: '#6ED4B5', card: 'rgba(255,255,255,.92)', keyword: '#7FE0C2'}},
  'life-2': {name: '暖阳胶片', category: 'life', bg: 'studio', font: 'serif', card: 'paper', avatar: 'oval', motion: 'smooth', sfx: 'soft', subtitle: 'shadow',
    p: {bg: '#EFE2CE', line: 'rgba(120,85,50,.12)', glowA: 'rgba(255,175,95,.46)', glowB: 'rgba(225,130,85,.34)', ink: '#3A2A1E', sub: '#7C6452', accent: '#D9693A', accent2: '#E9A15B', card: '#FFFBF3', keyword: '#FFB37A'}},
  'life-3': {name: '手账贴纸', category: 'life', bg: 'dots', font: 'kuaile', card: 'sticker', avatar: 'rounded', motion: 'bouncy', sfx: 'crisp', subtitle: 'box',
    p: {bg: '#FFF5DC', line: 'rgba(110,70,20,.14)', glowA: 'rgba(255,190,65,.38)', glowB: 'rgba(255,120,155,.28)', ink: '#2A2320', sub: '#7A6A5E', accent: '#FF6B8B', accent2: '#FFC23D', card: '#FFFFFF', keyword: '#FFC23D'}},

  'family-1': {name: '奶油童趣', category: 'family', bg: 'blobs', font: 'kuaile', card: 'sticker', avatar: 'oval', motion: 'bouncy', sfx: 'soft', subtitle: 'box',
    p: {bg: '#FFEDE6', line: 'rgba(0,0,0,0)', glowA: 'rgba(255,145,175,.48)', glowB: 'rgba(140,195,255,.42)', ink: '#4A2E35', sub: '#9A7880', accent: '#FF7FA3', accent2: '#7FB8FF', card: '#FFFFFF', keyword: '#FFB0C8'}},
  'family-2': {name: '实拍虚化·暖橙', category: 'family', bg: 'ambient', font: 'xiaowei', card: 'soft', avatar: 'circle', motion: 'smooth', sfx: 'soft', subtitle: 'shadow',
    p: {bg: '#FFF1E2', line: 'rgba(160,90,30,.08)', glowA: 'rgba(255,160,70,.42)', glowB: 'rgba(255,210,130,.36)', ink: '#4A2A12', sub: '#8A5B36', accent: '#E87320', accent2: '#FFB547', card: 'rgba(255,255,255,.92)', keyword: '#FFB547'}},
  'family-3': {name: '森林绿意', category: 'family', bg: 'studio', font: 'sans', card: 'soft', avatar: 'rounded', motion: 'spring', sfx: 'soft', subtitle: 'stroke',
    p: {bg: '#E4EDE0', line: 'rgba(50,90,45,.08)', glowA: 'rgba(115,180,95,.42)', glowB: 'rgba(220,205,130,.36)', ink: '#22331F', sub: '#5B7053', accent: '#4F8A3A', accent2: '#A3C46A', card: '#FFFFFF', keyword: '#B8E08A'}},

  'knowledge-1': {name: '潮流杂志', category: 'knowledge', bg: 'editorial', font: 'serif', card: 'editorial', avatar: 'square', motion: 'smooth', sfx: 'dry', subtitle: 'stroke',
    p: {bg: '#EFECE5', line: 'rgba(0,0,0,.07)', glowA: 'rgba(232,67,45,.16)', glowB: 'rgba(180,165,140,.28)', ink: '#111111', sub: '#5F5B54', accent: '#E8432D', accent2: '#111111', card: '#FFFFFF', keyword: '#FF7A66'}},
  'knowledge-2': {name: '黑板粉笔', category: 'knowledge', bg: 'chalk', font: 'brush', card: 'chalk', avatar: 'circle', motion: 'smooth', sfx: 'soft', subtitle: 'shadow',
    p: {dark: true, bg: '#183228', line: 'rgba(255,255,255,.06)', glowA: 'rgba(255,216,102,.18)', glowB: 'rgba(90,190,150,.18)', ink: '#F4F1E6', sub: '#B9C4B6', accent: '#FFD866', accent2: '#8FD3FF', card: 'rgba(255,255,255,.05)', keyword: '#FFD866'}},
  'knowledge-3': {name: '学霸笔记', category: 'knowledge', bg: 'lined', font: 'sans', card: 'note', avatar: 'rounded', motion: 'spring', sfx: 'dry', subtitle: 'stroke',
    p: {bg: '#F8F6EE', line: 'rgba(60,110,200,.14)', glowA: 'rgba(51,102,255,.16)', glowB: 'rgba(255,176,32,.18)', ink: '#1C2333', sub: '#6A7385', accent: '#3366FF', accent2: '#FFB020', card: '#FFFFFF', keyword: '#FFD24D'}},

  'business-1': {name: '深海流金·等高线', category: 'business', bg: 'topo', font: 'serif', card: 'glass', avatar: 'circle', motion: 'smooth', sfx: 'crisp', subtitle: 'stroke',
    p: {dark: true, bg: '#081120', line: 'rgba(212,175,95,.10)', glowA: 'rgba(212,175,95,.38)', glowB: 'rgba(42,100,210,.42)', ink: '#F5F0E4', sub: '#A9B2C3', accent: '#D4AF5F', accent2: '#F2D58C', card: 'rgba(16,28,50,.72)', keyword: '#F2D58C'}},
  'business-2': {name: '商务极简', category: 'business', bg: 'ambient', font: 'sans', card: 'editorial', avatar: 'rounded', motion: 'snap', sfx: 'dry', subtitle: 'box',
    p: {dark: true, bg: '#0F1117', line: 'rgba(255,255,255,.06)', glowA: 'rgba(46,107,255,.32)', glowB: 'rgba(255,212,0,.18)', ink: '#F4F6FA', sub: '#9BA3B4', accent: '#3B7BFF', accent2: '#FFD400', card: 'rgba(20,24,34,.82)', keyword: '#FFD400'}},
  'business-3': {name: '行情红绿', category: 'business', bg: 'perspective', font: 'sans', card: 'terminal', avatar: 'circle', motion: 'whip', sfx: 'tech', subtitle: 'kinetic',
    p: {dark: true, bg: '#0C0E13', line: 'rgba(255,77,79,.22)', glowA: 'rgba(255,70,70,.36)', glowB: 'rgba(30,200,120,.34)', ink: '#F1F3F6', sub: '#8C93A0', accent: '#FF4D4F', accent2: '#1FCB7A', card: 'rgba(20,24,32,.84)', keyword: '#FF6B6B'}},

  'travel-1': {name: '落日极光', category: 'travel', bg: 'aurora', font: 'xiaowei', card: 'glass', avatar: 'circle', motion: 'smooth', sfx: 'soft', subtitle: 'shadow',
    p: {dark: true, bg: '#1F0F26', line: 'rgba(255,255,255,0)', glowA: 'rgba(255,130,55,.60)', glowB: 'rgba(255,70,125,.48)', ink: '#FFF4EA', sub: '#F2C9B0', accent: '#FF9A3C', accent2: '#FF5E7E', card: 'rgba(42,20,46,.58)', keyword: '#FFC27A'}},
  'travel-2': {name: '海岸蓝', category: 'travel', bg: 'blobs', font: 'sans', card: 'soft', avatar: 'rounded', motion: 'spring', sfx: 'crisp', subtitle: 'shadow',
    p: {bg: '#E3F2F8', line: 'rgba(0,0,0,0)', glowA: 'rgba(55,175,230,.48)', glowB: 'rgba(255,215,135,.44)', ink: '#123040', sub: '#5D7F8E', accent: '#1E9BD7', accent2: '#5FD0C5', card: '#FFFFFF', keyword: '#8FE3FF'}},
  'travel-3': {name: '山野墨绿', category: 'travel', bg: 'studio', font: 'brush', card: 'paper', avatar: 'oval', motion: 'smooth', sfx: 'soft', subtitle: 'stroke',
    p: {bg: '#E3DFD0', line: 'rgba(40,60,40,.10)', glowA: 'rgba(70,120,70,.32)', glowB: 'rgba(195,155,90,.36)', ink: '#1F2B20', sub: '#5E6B5A', accent: '#2F5D3A', accent2: '#C08A3E', card: '#F8F6EE', keyword: '#E8C27A'}},
};

// 把 config.style 解析成一套完整的样子。
// style 可以是字符串 'life-1'，也可以是混搭对象：{base: 'life-1', palette: 'tech-1', font: 'kuaile', avatar: 'square'}
// 混搭时每一项既可以写风格编号（取那套风格的这一项），也可以直接写零件名。
export const resolveStyle = (style) => {
  const s = typeof style === 'string' ? {base: style} : style;
  const base = STYLES[s.base];
  if (!base) throw new Error(`未知风格 ${s.base}，可选：${Object.keys(STYLES).join(', ')}`);
  const pick = (key) => {
    const v = s[key];
    if (v === undefined) return base[key];
    return STYLES[v] ? STYLES[v][key] : v;
  };
  const p = s.palette ? (STYLES[s.palette] ? STYLES[s.palette].p : s.palette) : base.p;
  // 背景跟着配色走（深色配色配深色背景），除非单独指定
  const bg = s.bg ? pick('bg') : (s.palette && STYLES[s.palette] ? STYLES[s.palette].bg : base.bg);
  const font = FONTS[pick('font')];
  return {
    name: base.name, p, bg, card: pick('card'),
    font: {...font, title: `${font.title}, "Noto Sans SC", sans-serif`, body: `${font.body}, "PingFang SC", sans-serif`, sub: `${font.sub}, "Noto Sans SC", sans-serif`},
    avatar: AVATARS[pick('avatar')], motion: MOTIONS[pick('motion')], sfx: SFX_PACKS[pick('sfx')], subtitle: pick('subtitle'),
  };
};
