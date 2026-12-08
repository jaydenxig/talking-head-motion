// 渲染引擎：给一张分镜表 + 一套风格，画出整段视频。正片（Talk）和风格样板（Sample / Teaser）都用它。
import React, {createContext, useContext} from 'react';
import {AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig, Easing} from 'remotion';
import '@fontsource/noto-sans-sc/chinese-simplified-500.css';
import '@fontsource/noto-sans-sc/chinese-simplified-700.css';
import '@fontsource/noto-sans-sc/chinese-simplified-900.css';
import '@fontsource/noto-serif-sc/chinese-simplified-900.css';
import '@fontsource/zcool-kuaile/chinese-simplified-400.css';
import '@fontsource/ma-shan-zheng/chinese-simplified-400.css';
import '@fontsource/zcool-xiaowei/chinese-simplified-400.css';
import '@fontsource/zcool-qingke-huangyou/chinese-simplified-400.css';
import '@fontsource/jetbrains-mono/700.css';
import {MONO} from './styles.js';
import {buildSfx, beatsOf} from './sfx.js';
import {resolveLayout} from './resolve.js';
import {layoutOf, subtitleTop, zoneFor, floatZone, mediaFit, overlayPlace, picsPlace, faceBoxOf} from './layout.js';

const CLAMP = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'};
// 强调色上的文字：强调色偏亮就用深色字，偏暗就用白字
const lum = (hex) => { const n = parseInt(hex.slice(1, 7), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
const onAccent = (p) => (lum(p.accent) > 0.62 ? (p.dark ? p.bg : p.ink) : '#fff');
const Ctx = createContext(null);
const useLook = () => useContext(Ctx);

const GRAIN = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.4  0 0 0 0 0.32  0 0 0 0 0.22  0 0 0 0.16 0'/></filter><rect width='300' height='300' filter='url(%23n)'/></svg>")`;

// 每种状态的可见度（0..1），镜头边界做 handoff 秒的交叉淡化
const useWeights = (shots, handoff) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const XF = handoff * fps;
  const w = {full: 0, pip: 0, cutout: 0};
  shots.forEach((s, i) => {
    const a = s.from * fps, b = s.to * fps;
    const fin = i === 0 ? 1 : interpolate(f, [a - XF / 2, a + XF / 2], [0, 1], CLAMP);
    const fout = i === shots.length - 1 ? 1 : interpolate(f, [b - XF / 2, b + XF / 2], [1, 0], CLAMP);
    w[s.state] = Math.min(1, w[s.state] + Math.min(fin, fout));
  });
  return w;
};

// 进场：风格里的弹簧 + 风格里的动作；退场：handoff 秒淡出
const useEnter = (s, at) => {
  const L = useLook();
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const p = s.cont ? 1 : spring({frame: f - s.from * fps - at, fps, config: L.motion.spring});
  const out = s.contNext ? 1 : interpolate(f, [s.to * fps - L.handoff * fps, s.to * fps], [1, 0], CLAMP);
  return {p, out, f, fps, a: s.from * fps, L};
};
const useItem = (a, at) => {
  const L = useLook();
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  return spring({frame: f - a - at, fps, config: L.motion.spring});
};

// ---------- 电影级多维背景引擎 ----------
// 支持：自定义背景图/视频（bgMedia）、实拍口播虚化（ambient）、3D透视空间网格（perspective）、极光流体（aurora）、实体纸纹窗影（studio），及全部基础材质增强版
const STARS = Array.from({length: 26}, (_, i) => ({
  x: ((i * 73 + 19) % 94) + 3,
  y: ((i * 41 + 11) % 48) + 4,
  s: (i % 3) + 2,
  ph: i * 0.9,
}));
// 科技网络拓扑的固定节点与连线（确定性布局，零随机闪烁）
const NET_NODES = [
  [8, 16], [19, 32], [11, 56], [22, 78], [6, 86],
  [34, 14], [46, 24], [38, 84], [52, 88],
  [68, 16], [82, 22], [92, 12], [78, 44], [91, 54],
  [74, 76], [88, 82], [62, 86], [28, 48],
];
const NET_EDGES = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [1, 5], [5, 6], [2, 17], [1, 17],
  [3, 7], [7, 8], [8, 16], [6, 9], [9, 10], [10, 11], [10, 12], [12, 13],
  [12, 14], [13, 15], [14, 15], [14, 16], [9, 12], [17, 7],
];
// 3D 等距立体几何浮块布局（分布在四周形成舞台景深，中间留给主体卡片）
const ISO_BLOCKS = [
  {x: 6, y: 14, s: 1.05, ph: 0.2, hi: true},
  {x: 15, y: 68, s: 1.25, ph: 1.4, hi: false},
  {x: 4, y: 82, s: 0.72, ph: 2.3, hi: false},
  {x: 24, y: 86, s: 0.85, ph: 3.1, hi: true},
  {x: 82, y: 16, s: 1.15, ph: 0.8, hi: false},
  {x: 92, y: 36, s: 0.78, ph: 1.9, hi: true},
  {x: 86, y: 74, s: 1.32, ph: 2.7, hi: true},
  {x: 73, y: 86, s: 0.8, ph: 4.0, hi: false},
  {x: 18, y: 28, s: 0.65, ph: 4.8, hi: false},
  {x: 76, y: 26, s: 0.62, ph: 5.5, hi: false},
];

const Stage = ({talk, bgMedia, bgDim = 0.48}) => {
  const {p, bg, portrait} = useLook();
  const f = useCurrentFrame();
  const driftX = Math.sin(f / 55) * 120;
  const driftY = Math.cos(f / 70) * 80;
  const rot = Math.sin(f / 95) * 10;
  const gridMove = (f * 1.4) % 64;
  const isVid = bgMedia && /\.(mp4|mov|m4v|webm|mkv)$/i.test(bgMedia);
  const vignette = p.dark
    ? 'radial-gradient(ellipse at 50% 48%, transparent 38%, rgba(0,0,0,.58) 100%)'
    : 'radial-gradient(ellipse at 50% 45%, rgba(255,255,255,.22) 0%, transparent 56%, rgba(20,25,38,.16) 100%)';

  // 1. 自定义背景图 / 循环背景视频（config.bgMedia）
  if (bgMedia) {
    const kb = 1.04 + 0.04 * (0.5 + 0.5 * Math.sin(f / 120));
    return (
      <AbsoluteFill style={{background: p.bg, overflow: 'hidden'}}>
        <AbsoluteFill style={{transform: `scale(${kb})`}}>
          {isVid
            ? <OffthreadVideo src={staticFile(bgMedia)} muted loop style={{width: '100%', height: '100%', objectFit: 'cover'}} />
            : <Img src={staticFile(bgMedia)} style={{width: '100%', height: '100%', objectFit: 'cover'}} />}
        </AbsoluteFill>
        <AbsoluteFill style={{background: p.dark ? `rgba(8,12,22,${bgDim})` : `rgba(250,248,244,${Math.min(0.75, bgDim)})`}} />
        <AbsoluteFill style={{background: vignette}} />
      </AbsoluteFill>
    );
  }

  // 1.5 topo：高密度流体等高线地形波纹 + 坐标标尺（彻底告别单调色块）
  if (bg === 'topo') {
    const phase = f * 0.028;
    const rings = Array.from({length: 14}, (_, i) => i);
    const wavePath = (idx, baseY, amp, freq, shift) => {
      const pts = [];
      for (let x = -40; x <= 1040; x += 40) {
        const rad = (x / 1000) * Math.PI * freq + phase + shift + idx * 0.22;
        const y = baseY + Math.sin(rad) * amp + Math.cos(rad * 0.65 - idx * 0.35) * (amp * 0.55);
        pts.push(`${x === -40 ? 'M' : 'L'}${x},${y.toFixed(1)}`);
      }
      return pts.join(' ');
    };
    const strokeMain = p.dark ? `${p.accent}52` : `${p.accent}36`;
    const strokeSub = p.dark ? `${p.accent2}38` : `${p.ink}1C`;
    return (
      <AbsoluteFill style={{background: p.dark ? `radial-gradient(ellipse at 30% 20%, ${p.bg} 0%, #05070E 100%)` : `linear-gradient(150deg, #FFFFFF 0%, ${p.bg} 100%)`, overflow: 'hidden'}}>
        <div style={{position: 'absolute', left: -140 + driftX * 0.5, top: -180, width: 1100, height: 820, borderRadius: '50%', background: `radial-gradient(closest-side, ${p.glowA}, transparent 72%)`, filter: 'blur(36px)', opacity: 0.72}} />
        <div style={{position: 'absolute', right: -140 - driftX * 0.5, bottom: -180, width: 1100, height: 820, borderRadius: '50%', background: `radial-gradient(closest-side, ${p.glowB}, transparent 72%)`, filter: 'blur(36px)', opacity: 0.68}} />
        {/* 全幅动态等高线矢量层 */}
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" style={{position: 'absolute', inset: 0, width: '100%', height: '100%'}}>
          {/* 左上 + 右下同心流体地形环 */}
          {rings.map((i) => {
            const rx = 120 + i * 42 + Math.sin(phase + i * 0.4) * 14;
            const ry = 85 + i * 32 + Math.cos(phase + i * 0.3) * 12;
            return (
              <g key={`c${i}`}>
                <ellipse cx={120 + Math.sin(phase) * 18} cy={140 + Math.cos(phase) * 14} rx={rx} ry={ry}
                  transform={`rotate(${-24 + i * 2.5}, 120, 140)`} fill="none" stroke={i % 3 === 0 ? strokeMain : strokeSub} strokeWidth={i % 3 === 0 ? 1.8 : 1.1} />
                <ellipse cx={890 - Math.sin(phase) * 16} cy={860 - Math.cos(phase) * 14} rx={rx * 1.08} ry={ry * 0.95}
                  transform={`rotate(${18 - i * 2}, 890, 860)`} fill="none" stroke={i % 3 === 0 ? strokeMain : strokeSub} strokeWidth={i % 3 === 0 ? 1.8 : 1.1} />
              </g>
            );
          })}
          {/* 贯穿画面的柔和等高线波浪带 */}
          {Array.from({length: 9}, (_, i) => (
            <path key={`w${i}`} d={wavePath(i, 240 + i * 68, 36 + (i % 3) * 10, 2.2, i * 0.5)} fill="none" stroke={i % 2 === 0 ? strokeMain : strokeSub} strokeWidth={i === 4 ? 2.2 : 1.2} />
          ))}
        </svg>
        {/* 精致四角定位十字 + 坐标标尺 */}
        {[ [44, 44], [44, null], [null, 44], [null, null] ].map(([t, l], idx) => (
          <div key={idx} style={{position: 'absolute', top: t ?? undefined, bottom: t === null ? 44 : undefined, left: l ?? undefined, right: l === null ? 44 : undefined,
            fontFamily: MONO, fontSize: 18, letterSpacing: 3, color: p.dark ? 'rgba(255,255,255,.30)' : 'rgba(20,30,50,.28)', fontWeight: 700}}>
            {['+ 01 // TOPO', '02 // LAYER +', '+ 03 // GRID', '2026 // AI +'][idx]}
          </div>
        ))}
        <AbsoluteFill style={{backgroundImage: GRAIN, opacity: p.dark ? 0.16 : 0.28}} />
        <AbsoluteFill style={{background: vignette}} />
      </AbsoluteFill>
    );
  }

  // 1.6 isometric：3D 等距立体几何浮块舞台（立体阴影 + 浮空呼吸 + 空间坐标线）
  if (bg === 'isometric') {
    const cube = (b, idx) => {
      const bob = Math.sin(f / 32 + b.ph) * 16;
      const topC = b.hi ? p.accent : (p.dark ? '#28334E' : '#FFFFFF');
      const leftC = b.hi ? `${p.accent}BB` : (p.dark ? '#182136' : '#DCE4F2');
      const rightC = b.hi ? p.accent2 : (p.dark ? '#111829' : '#C6D2E6');
      const stroke = p.dark ? 'rgba(255,255,255,.16)' : 'rgba(20,35,70,.12)';
      return (
        <div key={idx} style={{position: 'absolute', left: `${b.x}%`, top: `${b.y}%`, transform: `translate(-50%, -50%) translateY(${bob}px) scale(${b.s * (portrait ? 0.9 : 1.15)})`}}>
          <svg width="160" height="180" viewBox="0 0 160 180" style={{overflow: 'visible', filter: b.hi ? `drop-shadow(0 24px 36px ${p.accent}44)` : 'drop-shadow(0 22px 28px rgba(0,0,0,.22))'}}>
            {/* 底部悬浮软影 */}
            <polygon points="80,170 132,144 80,118 28,144" fill={p.dark ? 'rgba(0,0,0,.45)' : 'rgba(30,50,90,.12)'} />
            {/* 顶面 */}
            <polygon points="80,18 140,50 80,82 20,50" fill={topC} stroke={stroke} strokeWidth="1.5" />
            {/* 左侧面 */}
            <polygon points="20,50 80,82 80,142 20,110" fill={leftC} stroke={stroke} strokeWidth="1.5" />
            {/* 右侧面 */}
            <polygon points="140,50 80,82 80,142 140,110" fill={rightC} stroke={stroke} strokeWidth="1.5" />
          </svg>
        </div>
      );
    };
    return (
      <AbsoluteFill style={{background: p.dark ? `linear-gradient(145deg, ${p.bg} 0%, #050812 100%)` : `linear-gradient(145deg, #F9FBFF 0%, ${p.bg} 100%)`, overflow: 'hidden'}}>
        {/* 等距 30° 建筑菱形参考底网 */}
        <svg style={{position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: p.dark ? 0.22 : 0.35}}>
          <defs>
            <pattern id="isoGrid" width="120" height="69.28" patternUnits="userSpaceOnUse">
              <path d="M0 34.64 L60 0 L120 34.64 L60 69.28 Z" fill="none" stroke={p.dark ? p.accent : p.ink} strokeOpacity="0.28" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#isoGrid)" />
        </svg>
        <div style={{position: 'absolute', left: -120 + driftX * 0.5, top: -120, width: 1000, height: 800, borderRadius: '50%', background: `radial-gradient(closest-side, ${p.glowA}, transparent 72%)`, filter: 'blur(42px)', opacity: 0.72}} />
        <div style={{position: 'absolute', right: -120 - driftX * 0.5, bottom: -140, width: 1000, height: 800, borderRadius: '50%', background: `radial-gradient(closest-side, ${p.glowB}, transparent 72%)`, filter: 'blur(42px)', opacity: 0.68}} />
        {ISO_BLOCKS.map(cube)}
        <AbsoluteFill style={{backgroundImage: GRAIN, opacity: p.dark ? 0.14 : 0.24}} />
        <AbsoluteFill style={{background: vignette}} />
      </AbsoluteFill>
    );
  }

  // 1.7 network：科技节点拓扑网络 + 动态光脉冲穿梭 + 同心雷达 HUD 刻度
  if (bg === 'network') {
    const pulseT = (f % 90) / 90;
    const lineCol = p.dark ? `${p.accent}55` : `${p.accent}44`;
    return (
      <AbsoluteFill style={{background: p.dark ? `radial-gradient(circle at 50% 45%, #111932 0%, ${p.bg} 62%, #04060D 100%)` : `linear-gradient(155deg, #F7FAFF 0%, ${p.bg} 100%)`, overflow: 'hidden'}}>
        {/* 中心大型雷达同心圆与刻度环 */}
        <svg viewBox="0 0 1000 1000" style={{position: 'absolute', left: '50%', top: '50%', width: portrait ? '130%' : '82%', height: portrait ? '85%' : '135%', transform: `translate(-50%, -50%) rotate(${f * 0.14}deg)`, opacity: p.dark ? 0.32 : 0.22}}>
          <circle cx="500" cy="500" r="240" fill="none" stroke={p.accent} strokeWidth="1.5" strokeDasharray="10 14" />
          <circle cx="500" cy="500" r="360" fill="none" stroke={p.accent2} strokeWidth="1.5" strokeDasharray="4 10" />
          <circle cx="500" cy="500" r="460" fill="none" stroke={p.accent} strokeWidth="1" strokeDasharray="24 18" />
          {Array.from({length: 24}, (_, k) => {
            const ang = (k / 24) * Math.PI * 2;
            const x1 = 500 + Math.cos(ang) * 348, y1 = 500 + Math.sin(ang) * 348;
            const x2 = 500 + Math.cos(ang) * 372, y2 = 500 + Math.sin(ang) * 372;
            return <line key={k} x1={x1} y1={y1} x2={x2} y2={y2} stroke={p.accent2} strokeWidth={k % 3 === 0 ? 3 : 1.2} />;
          })}
        </svg>
        {/* 节点连线与沿线流动的光脉冲（按画布横竖比匹配 viewBox，避免节点被拉伸成椭圆） */}
        <svg viewBox={portrait ? '0 0 100 178' : '0 0 178 100'} style={{position: 'absolute', inset: 0, width: '100%', height: '100%'}}>
          {NET_EDGES.map(([a, b], idx) => {
            const sx = portrait ? 1 : 1.78, sy = portrait ? 1.78 : 1;
            const na = NET_NODES[a], nb = NET_NODES[b];
            const ax = (na[0] + Math.sin(f / 45 + a) * 1.1) * sx, ay = (na[1] + Math.cos(f / 50 + a) * 1.1) * sy;
            const bx = (nb[0] + Math.sin(f / 45 + b) * 1.1) * sx, by = (nb[1] + Math.cos(f / 50 + b) * 1.1) * sy;
            const pt = (pulseT + idx * 0.13) % 1;
            const px = ax + (bx - ax) * pt, py = ay + (by - ay) * pt;
            return (
              <g key={idx}>
                <line x1={ax} y1={ay} x2={bx} y2={by} stroke={lineCol} strokeWidth="0.28" />
                {idx % 2 === 0 && <circle cx={px} cy={py} r="0.62" fill={p.accent2} opacity="0.92" />}
              </g>
            );
          })}
          {NET_NODES.map(([nx, ny], i) => {
            const sx = portrait ? 1 : 1.78, sy = portrait ? 1.78 : 1;
            const x = (nx + Math.sin(f / 45 + i) * 1.1) * sx, y = (ny + Math.cos(f / 50 + i) * 1.1) * sy;
            return (
              <g key={i}>
                <circle cx={x} cy={y} r="1.45" fill={p.accent} opacity="0.22" />
                <circle cx={x} cy={y} r="0.56" fill={i % 3 === 0 ? p.accent2 : p.accent} opacity="0.9" />
              </g>
            );
          })}
        </svg>
        <AbsoluteFill style={{backgroundImage: GRAIN, opacity: 0.16}} />
        <AbsoluteFill style={{background: vignette}} />
      </AbsoluteFill>
    );
  }

  // 1.8 editorial：潮流杂志巨字跑马灯水印 + 半调网点 Halftone + 标尺刻度（视觉密度极高！）
  if (bg === 'editorial') {
    const scrollA = -((f * 2.2) % 900);
    const scrollB = ((f * 1.8) % 900) - 900;
    const wmCol = p.dark ? 'rgba(255,255,255,.055)' : 'rgba(20,24,36,.055)';
    const wmStroke = p.dark ? `${p.accent}24` : `${p.accent}22`;
    const rowText = 'WORKFLOW · MOTION · SYSTEM · DESIGN · SIGNAL · AI STUDIO · ';
    return (
      <AbsoluteFill style={{background: p.bg, overflow: 'hidden'}}>
        {/* 半调复古网点 + 斜向柔光 */}
        <AbsoluteFill style={{backgroundImage: `radial-gradient(${p.dark ? 'rgba(255,255,255,.11)' : 'rgba(20,24,36,.10)'} 2px, transparent 2px)`, backgroundSize: '20px 20px', opacity: 0.72}} />
        <div style={{position: 'absolute', left: -160, top: -180, width: 1100, height: 800, borderRadius: '50%', background: `radial-gradient(closest-side, ${p.glowA}, transparent 72%)`, opacity: 0.65}} />
        <div style={{position: 'absolute', right: -160, bottom: -180, width: 1100, height: 800, borderRadius: '50%', background: `radial-gradient(closest-side, ${p.glowB}, transparent 72%)`, opacity: 0.6}} />
        {/* 潮流巨字斜排动态跑马灯水印 */}
        <div style={{position: 'absolute', inset: '-18%', transform: 'rotate(-10deg)', display: 'flex', flexDirection: 'column', justifyContent: 'space-around', pointerEvents: 'none', overflow: 'hidden'}}>
          {[0, 1, 2, 3, 4].map((r) => (
            <div key={r} style={{whiteSpace: 'nowrap', fontFamily: MONO, fontWeight: 900, fontSize: portrait ? 136 : 156, letterSpacing: 12, lineHeight: 0.95,
              transform: `translateX(${r % 2 === 0 ? scrollA : scrollB}px)`,
              color: r % 2 === 0 ? wmCol : 'transparent',
              WebkitTextStroke: r % 2 === 0 ? 'none' : `2px ${wmStroke}`}}>
              {rowText + rowText}
            </div>
          ))}
        </div>
        {/* 上下电影胶片/杂志标尺刻度边栏 */}
        <div style={{position: 'absolute', left: 36, right: 36, top: 26, height: 18, borderBottom: `1.5px solid ${p.dark ? 'rgba(255,255,255,.18)' : 'rgba(20,24,36,.16)'}`, display: 'flex', justifyContent: 'space-between', fontFamily: MONO, fontSize: 14, color: p.dark ? 'rgba(255,255,255,.32)' : 'rgba(20,24,36,.32)'}}>
          <span>ISSUE // 2026</span><span>RATIO {portrait ? '9:16' : '16:9'}</span><span>FRAME {String(f).padStart(4, '0')}</span>
        </div>
        <div style={{position: 'absolute', left: 36, right: 36, bottom: 26, height: 18, borderTop: `1.5px solid ${p.dark ? 'rgba(255,255,255,.18)' : 'rgba(20,24,36,.16)'}`, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', fontFamily: MONO, fontSize: 14, color: p.dark ? 'rgba(255,255,255,.32)' : 'rgba(20,24,36,.32)'}}>
          <span>MOTION ENGINE</span><span>● REC</span><span>VISUAL ARCHIVE</span>
        </div>
        <AbsoluteFill style={{backgroundImage: GRAIN, opacity: p.dark ? 0.16 : 0.30}} />
        <AbsoluteFill style={{background: vignette}} />
      </AbsoluteFill>
    );
  }

  // 2. ambient：实拍口播动态虚化铺底（人在动，背景环境光影跟着呼吸）
  if (bg === 'ambient' && talk) {
    return (
      <AbsoluteFill style={{background: p.bg, overflow: 'hidden'}}>
        <AbsoluteFill style={{transform: 'scale(1.26)', filter: p.dark ? 'blur(46px) saturate(1.35) brightness(0.55)' : 'blur(48px) saturate(1.25) brightness(1.06)'}}>
          <OffthreadVideo src={staticFile(talk)} muted style={{width: '100%', height: '100%', objectFit: 'cover'}} />
        </AbsoluteFill>
        <AbsoluteFill style={{background: p.dark
          ? `linear-gradient(155deg, ${p.bg}B8 0%, rgba(8,12,22,.56) 50%, ${p.bg}CC 100%)`
          : `linear-gradient(155deg, ${p.bg}A8 0%, rgba(255,255,255,.52) 52%, ${p.bg}BF 100%)`}} />
        <div style={{position: 'absolute', left: -180 + driftX, top: -160 + driftY * 0.5, width: 1100, height: 820, borderRadius: '50%', background: `radial-gradient(closest-side, ${p.glowA}, transparent)`, filter: 'blur(36px)', opacity: 0.72}} />
        <div style={{position: 'absolute', right: -160 - driftX, bottom: -180, width: 1100, height: 820, borderRadius: '50%', background: `radial-gradient(closest-side, ${p.glowB}, transparent)`, filter: 'blur(36px)', opacity: 0.65}} />
        <AbsoluteFill style={{backgroundImage: GRAIN, opacity: p.dark ? 0.16 : 0.28}} />
        <AbsoluteFill style={{background: vignette}} />
      </AbsoluteFill>
    );
  }

  // 3. perspective：3D 透视推进空间网格 + 地平线发光 + 流动光束 + 星尘
  if (bg === 'perspective') {
    const horizon = portrait ? '56%' : '54%';
    return (
      <AbsoluteFill style={{background: `linear-gradient(180deg, ${p.bg} 0%, #05070B 100%)`, overflow: 'hidden'}}>
        {/* 上方空间斜向光束 */}
        <div style={{position: 'absolute', left: '12%', top: -180, width: 520, height: 1100, background: `linear-gradient(180deg, ${p.glowA}, transparent 75%)`, transform: `rotate(${-22 + rot * 0.4}deg) translateX(${driftX * 0.5}px)`, filter: 'blur(54px)', opacity: 0.85}} />
        <div style={{position: 'absolute', right: '8%', top: -140, width: 480, height: 1050, background: `linear-gradient(180deg, ${p.glowB}, transparent 75%)`, transform: `rotate(${24 - rot * 0.4}deg) translateX(${-driftX * 0.5}px)`, filter: 'blur(54px)', opacity: 0.75}} />
        {/* 微星尘 */}
        {STARS.map((st, i) => (
          <div key={i} style={{position: 'absolute', left: `${st.x}%`, top: `${st.y}%`, width: st.s, height: st.s, borderRadius: 99, background: i % 2 ? p.accent2 : '#FFFFFF',
            opacity: 0.22 + 0.35 * (0.5 + 0.5 * Math.sin(f / 26 + st.ph))}} />
        ))}
        {/* 地平线辉光 */}
        <div style={{position: 'absolute', left: '-10%', right: '-10%', top: horizon, height: 220, marginTop: -110, background: `radial-gradient(ellipse at 50% 50%, ${p.glowA}, ${p.glowB} 45%, transparent 72%)`, filter: 'blur(26px)', opacity: 0.9}} />
        <div style={{position: 'absolute', left: 0, right: 0, top: horizon, height: 2, background: `linear-gradient(90deg, transparent 5%, ${p.accent}AA 35%, ${p.accent2}CC 50%, ${p.accent}AA 65%, transparent 95%)`}} />
        {/* 下半屏真 3D 透视推进网格 */}
        <div style={{position: 'absolute', left: '-25%', right: '-25%', top: horizon, bottom: '-20%', perspective: '520px', overflow: 'hidden'}}>
          <div style={{position: 'absolute', inset: 0, transformOrigin: '50% 0%', transform: 'rotateX(68deg) scale(1.48)',
            backgroundImage: `linear-gradient(${p.accent}66 2px, transparent 2px), linear-gradient(90deg, ${p.accent2}55 2px, transparent 2px)`,
            backgroundSize: '72px 72px', backgroundPosition: `0px ${gridMove}px`,
            WebkitMaskImage: 'linear-gradient(180deg, transparent 0%, rgba(0,0,0,1) 20%, rgba(0,0,0,.78) 100%)',
            maskImage: 'linear-gradient(180deg, transparent 0%, rgba(0,0,0,1) 20%, rgba(0,0,0,.78) 100%)'}} />
        </div>
        <AbsoluteFill style={{backgroundImage: GRAIN, opacity: 0.18}} />
        <AbsoluteFill style={{background: vignette}} />
      </AbsoluteFill>
    );
  }

  // 4. aurora：电影级极光流体光幕（三层大尺度斜向流光 + 中心聚光 + 胶片颗粒）
  if (bg === 'aurora') {
    return (
      <AbsoluteFill style={{background: p.bg, overflow: 'hidden'}}>
        <div style={{position: 'absolute', left: '-22%', top: '-18%', width: '95%', height: '68%', borderRadius: '46%',
          background: `radial-gradient(ellipse at 45% 50%, ${p.glowA}, transparent 70%)`,
          transform: `translate(${driftX}px, ${driftY * 0.6}px) rotate(${-16 + rot}deg) scale(1.18)`, filter: 'blur(64px)', opacity: 0.95}} />
        <div style={{position: 'absolute', right: '-24%', bottom: '-18%', width: '95%', height: '72%', borderRadius: '44%',
          background: `radial-gradient(ellipse at 55% 50%, ${p.glowB}, transparent 70%)`,
          transform: `translate(${-driftX}px, ${-driftY * 0.6}px) rotate(${18 - rot}deg) scale(1.22)`, filter: 'blur(68px)', opacity: 0.92}} />
        {/* 中央流光丝带 */}
        <div style={{position: 'absolute', left: '-15%', right: '-15%', top: '28%', height: '42%',
          background: `linear-gradient(110deg, transparent 10%, ${p.glowA} 38%, ${p.glowB} 64%, transparent 90%)`,
          transform: `skewY(${-9 + rot * 0.3}deg) translateY(${driftY * 0.45}px)`, filter: 'blur(52px)', opacity: 0.55}} />
        {/* 极细建筑网格点缀（暗夜空间层次） */}
        <AbsoluteFill style={{backgroundImage: `linear-gradient(${p.line} 1px, transparent 1px), linear-gradient(90deg, ${p.line} 1px, transparent 1px)`, backgroundSize: '88px 88px', opacity: 0.55}} />
        <AbsoluteFill style={{backgroundImage: GRAIN, opacity: 0.22}} />
        <AbsoluteFill style={{background: vignette}} />
      </AbsoluteFill>
    );
  }

  // 5. studio：实体美术纸纹 + 自然斜角窗影光斑（彻底治好浅色系空白 PPT 感）
  if (bg === 'studio') {
    const sunShift = Math.sin(f / 80) * 55;
    return (
      <AbsoluteFill style={{background: `linear-gradient(135deg, #FFFFFF 0%, ${p.bg} 42%, ${p.bg} 100%)`, overflow: 'hidden'}}>
        {/* 柔和环境色光比 */}
        <div style={{position: 'absolute', right: -160 + sunShift, top: -220, width: 1200, height: 920, borderRadius: '50%', background: `radial-gradient(closest-side, ${p.glowA}, transparent 72%)`, opacity: 0.72}} />
        <div style={{position: 'absolute', left: -200 - sunShift * 0.6, bottom: -260, width: 1150, height: 880, borderRadius: '50%', background: `radial-gradient(closest-side, ${p.glowB}, transparent 72%)`, opacity: 0.65}} />
        {/* 自然 45° 窗格柔光柱与阴影（缓慢移动模拟自然阳光） */}
        <div style={{position: 'absolute', inset: '-30%', transform: `rotate(-26deg) translateX(${sunShift}px)`, pointerEvents: 'none', opacity: 0.55}}>
          <div style={{position: 'absolute', left: '12%', top: 0, bottom: 0, width: '16%', background: 'linear-gradient(90deg, transparent, rgba(255,255,255,.88), transparent)', filter: 'blur(26px)'}} />
          <div style={{position: 'absolute', left: '42%', top: 0, bottom: 0, width: '20%', background: 'linear-gradient(90deg, transparent, rgba(255,255,255,.78), transparent)', filter: 'blur(32px)'}} />
          <div style={{position: 'absolute', left: '74%', top: 0, bottom: 0, width: '14%', background: 'linear-gradient(90deg, transparent, rgba(255,255,255,.70), transparent)', filter: 'blur(28px)'}} />
          {/* 柔和窗框斜影 */}
          <div style={{position: 'absolute', left: '31%', top: 0, bottom: 0, width: '7%', background: 'linear-gradient(90deg, transparent, rgba(20,30,50,.09), transparent)', filter: 'blur(18px)'}} />
          <div style={{position: 'absolute', left: '64%', top: 0, bottom: 0, width: '6%', background: 'linear-gradient(90deg, transparent, rgba(20,30,50,.08), transparent)', filter: 'blur(18px)'}} />
        </div>
        {/* 细腻画纸肌理 + 微弱排印坐标网格 */}
        <AbsoluteFill style={{backgroundImage: `linear-gradient(${p.line} 1px, transparent 1px), linear-gradient(90deg, ${p.line} 1px, transparent 1px)`, backgroundSize: '72px 72px', opacity: 0.65}} />
        <AbsoluteFill style={{backgroundImage: GRAIN, opacity: 0.65}} />
        <AbsoluteFill style={{background: vignette}} />
      </AbsoluteFill>
    );
  }

  // 6. 原有基础材质（全部增强光影层次、动态幅度与暗角）
  const glows = (big) => (
    <>
      <div style={{position: 'absolute', left: -220 + driftX * 0.7, top: -200 + driftY * 0.5, width: big ? 1320 : 1020, height: big ? 980 : 780, borderRadius: '50%', background: `radial-gradient(closest-side, ${p.glowA}, transparent 72%)`, filter: 'blur(28px)'}} />
      <div style={{position: 'absolute', right: -200 - driftX * 0.7, bottom: -220 - driftY * 0.5, width: big ? 1350 : 1050, height: big ? 1020 : 800, borderRadius: '50%', background: `radial-gradient(closest-side, ${p.glowB}, transparent 72%)`, filter: 'blur(28px)'}} />
    </>
  );
  const layer = {
    grid: <AbsoluteFill style={{backgroundImage: `linear-gradient(${p.line} 1px, transparent 1px), linear-gradient(90deg, ${p.line} 1px, transparent 1px)`, backgroundSize: '48px 48px'}} />,
    darkgrid: <AbsoluteFill style={{backgroundImage: `linear-gradient(${p.line} 1px, transparent 1px), linear-gradient(90deg, ${p.line} 1px, transparent 1px)`, backgroundSize: '64px 64px'}} />,
    scan: <AbsoluteFill style={{backgroundImage: `repeating-linear-gradient(0deg, ${p.line} 0 2px, transparent 2px 6px)`}} />,
    dots: <AbsoluteFill style={{backgroundImage: `radial-gradient(${p.line} 3px, transparent 3px)`, backgroundSize: '32px 32px'}} />,
    paper: <AbsoluteFill style={{backgroundImage: GRAIN, opacity: 0.9}} />,
    chalk: <AbsoluteFill style={{backgroundImage: GRAIN, opacity: 0.42, mixBlendMode: 'screen'}} />,
    lined: <AbsoluteFill style={{backgroundImage: `repeating-linear-gradient(0deg, transparent 0 55px, ${p.line} 55px 56px)`}}><div style={{position: 'absolute', left: 150, top: 0, bottom: 0, width: 2.5, background: 'rgba(230,80,80,.30)'}} /></AbsoluteFill>,
    plain: <AbsoluteFill style={{backgroundImage: `linear-gradient(90deg, ${p.line} 1px, transparent 1px)`, backgroundSize: '240px 100%'}} />,
  }[bg];
  const base = bg === 'sunset' ? `linear-gradient(180deg, ${p.bg} 0%, #6A2C4A 55%, #C8553D 100%)` : p.bg;
  return (
    <AbsoluteFill style={{background: base, overflow: 'hidden'}}>
      {glows(bg === 'blobs' || bg === 'sunset' || bg === 'darkglow')}
      {layer}
      <AbsoluteFill style={{backgroundImage: GRAIN, opacity: p.dark ? 0.16 : 0.25}} />
      <AbsoluteFill style={{background: vignette}} />
    </AbsoluteFill>
  );
};

// ---------- 卡片外观 ----------
const cardStyle = (L) => {
  const {p} = L;
  const S = {
    clean: {background: p.card, borderRadius: 18, boxShadow: '0 30px 80px rgba(30,60,120,.16)'},
    glass: {background: p.card, borderRadius: 20, border: '1px solid rgba(255,255,255,.16)', boxShadow: `0 0 40px ${p.accent}33, 0 24px 60px rgba(0,0,0,.35)`, backdropFilter: 'blur(14px)'},
    terminal: {background: p.card, borderRadius: 6, border: `1.5px solid ${p.accent}`, boxShadow: `0 0 28px ${p.accent}40`},
    soft: {background: p.card, borderRadius: 34, boxShadow: '0 18px 50px rgba(0,0,0,.07)'},
    paper: {background: p.card, borderRadius: 4, boxShadow: '0 12px 30px rgba(80,50,20,.18)'},
    sticker: {background: p.card, borderRadius: 22, border: `3px solid ${p.ink}`, boxShadow: `7px 7px 0 ${p.ink}`},
    editorial: {background: p.card, borderRadius: 0, borderTop: `8px solid ${p.accent}`, boxShadow: '0 20px 60px rgba(0,0,0,.08)'},
    chalk: {background: p.card, borderRadius: 14, border: '3px dashed rgba(255,255,255,.55)'},
    note: {background: p.card, borderRadius: 10, borderLeft: `12px solid ${p.accent}`, boxShadow: '0 10px 30px rgba(30,40,80,.10)'},
  };
  return S[L.card] || S.clean;
};
const tiltOf = (L) => (L.card === 'paper' || L.card === 'sticker' ? -1.2 : 0);

// solid：叠在口播画面上时，半透明卡片换成实底，免得看不清
const Box = ({children, style, solid}) => {
  const L = useLook();
  const fill = solid && (L.card === 'glass' || L.card === 'chalk') ? {background: `${L.p.bg}EE`} : {};
  return (
    <div style={{position: 'relative', ...cardStyle(L), ...fill, ...style}}>
      {L.card === 'paper' && <div style={{position: 'absolute', top: -16, left: '50%', marginLeft: -60, width: 120, height: 32, background: `${L.p.accent2}88`, transform: 'rotate(-3deg)'}} />}
      {children}
    </div>
  );
};

const Kicker = ({children}) => {
  const {p} = useLook();
  return <div style={{fontFamily: MONO, fontSize: 24, letterSpacing: 6, color: p.accent, fontWeight: 700}}>{children}</div>;
};
const Title = ({children, size, style}) => {
  const {p, font} = useLook();
  return <div style={{fontFamily: font.title, fontWeight: font.titleWeight, fontSize: size, color: p.ink, lineHeight: 1.25, ...style}}>{children}</div>;
};
const Pill = ({children, q, big}) => {
  const {p, font} = useLook();
  return (
    <div style={{display: 'inline-block', padding: big ? '26px 60px' : '14px 34px', borderRadius: 999, color: onAccent(p), fontFamily: font.sub, fontWeight: font.subWeight, fontSize: big ? 68 : 40,
      background: `linear-gradient(90deg, ${p.accent}, ${p.accent2})`, boxShadow: `0 16px 40px ${p.accent}55`, opacity: q, transform: `scale(${0.85 + 0.15 * q})`}}>{children}</div>
  );
};

// ---------- 图卡 ----------
// 图卡放在版式给的区域里居中
// pad：给小头像让出的一条（录屏卡用）
// media：截图、录屏这类会撑满的卡，区域下边收到字幕上方
const Center = ({children, out, s, pad, media}) => {
  const L = useLook();
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const z = zoneFor(L, s, media);
  // 慢推：图卡出全以后人在小窗里，画面几乎不动，看着像卡住了。整张卡在这一镜里极慢地放大一点点（默认 3%）
  const len = (s.to - s.from) * fps;
  const push = s && !s.cont && !s.contNext && len > fps * 2.5 ? 1 + (L.drift || 0) * interpolate(f - s.from * fps, [0, len], [0, 1], CLAMP) : 1;
  return (
    <div style={{position: 'absolute', left: z.left, width: z.width, top: z.top, height: z.height, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: out, boxSizing: 'border-box', ...pad}}>
      <div style={{position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', transform: `scale(${z.scale * push})`}}>
        {children}
        {s && s.card && s.card.mock && (
          <div style={{position: 'absolute', right: 0, top: -46, padding: '4px 14px', borderRadius: 8, fontFamily: '"Noto Sans SC", sans-serif', fontWeight: 700, fontSize: 24, letterSpacing: 2,
            color: L.p.sub, border: `2px solid ${L.p.sub}`, opacity: 0.75 * out}}>示意</div>
        )}
      </div>
    </div>
  );
};

// ---------- 图片 / 录屏：按原始尺寸排版，可以只显示一块、滚动、框重点 ----------
const FocusBox = ({box, a, at, until, k, bound}) => {
  const {p} = useLook();
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const q = spring({frame: f - a - at, fps, config: {damping: 16, stiffness: 190}});
  // 下一个重点出现时，这一个就退场：同一时刻只框一处
  const stay = until === null ? 1 : interpolate(f, [a + until - 6, a + until], [1, 0], CLAMP);
  // 录屏在滚动：框的位置量了前后两处，中间跟着走
  const m = box.rect2 ? interpolate(f - a - at, [0, fps], [0, 1], CLAMP) : 0;
  const [x, y, w, h] = box.rect.map((v, i) => (box.rect2 ? v + (box.rect2[i] - v) * m : v));
  const pad = 10;
  // 小字标签：右边放得下就放右边，放不下放上面，免得盖住上一行字
  const labelW = box.label ? [...box.label].length * 30 + 40 : 0;
  const right = (x + w) * k + pad + 14 + labelW < bound;
  const place = right ? {left: '100%', marginLeft: 14, top: '50%', transform: 'translateY(-50%)'} : {left: -5, bottom: '100%', marginBottom: 10};
  return (
    <div style={{position: 'absolute', left: x * k - pad, top: y * k - pad, width: w * k + pad * 2, height: h * k + pad * 2, boxSizing: 'border-box', borderRadius: 12,
      border: `5px solid ${p.accent}`, background: `${p.accent}1A`, boxShadow: `0 0 0 5px ${p.accent}33, 0 10px 30px ${p.accent}55`, opacity: q * stay, transform: `scale(${1.25 - 0.25 * q})`}}>
      {box.label && (
        <div style={{position: 'absolute', ...place, padding: '6px 18px', borderRadius: 10, whiteSpace: 'nowrap', background: p.accent, color: onAccent(p),
          fontFamily: '"Noto Sans SC", sans-serif', fontWeight: 700, fontSize: 28}}>{box.label}</div>
      )}
    </div>
  );
};
const Media = ({s, fit, video}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const c = s.card;
  const B = beatsOf(s);
  const a = Math.round(s.from * fps), end = Math.round(s.to * fps);
  const y = fit.travel ? interpolate(f, [a + B.appear + 14, Math.max(a + B.appear + 30, end - 16)], [0, -fit.travel], {...CLAMP, easing: Easing.inOut(Easing.quad)}) : 0;
  const boxes = c.focusBoxes || [];
  const beats = B.focus || [];
  return (
    <div style={{position: 'relative', width: fit.dw, height: fit.dh, overflow: 'hidden'}}>
      <div style={{position: 'absolute', left: -fit.c.x * fit.k, top: -fit.c.y * fit.k + y, width: fit.iw * fit.k, height: fit.ih * fit.k}}>
        {video
          ? <Sequence from={a} layout="none"><OffthreadVideo src={staticFile(c.src)} startFrom={Math.round((c.start || 0) * fps)} playbackRate={c.rate || 1} muted={!c.sound} style={{width: '100%', height: '100%', display: 'block'}} /></Sequence>
          : <Img src={staticFile(c.img)} style={{width: '100%', height: '100%', display: 'block'}} />}
        {(c.maskBoxes || []).map((r, i) => (
          <div key={`m${i}`} style={{position: 'absolute', left: r[0] * fit.k - 6, top: r[1] * fit.k - 4, width: r[2] * fit.k + 12, height: r[3] * fit.k + 8, borderRadius: 6,
            backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)', background: 'rgba(140,140,140,.35)'}} />
        ))}
        {boxes.map((b, i) => {
          // 录屏上的框最多留 1.2 秒（画面在动，留久了就对不上了）；截图上的框留到下一个出现
          const next = i + 1 < beats.length ? beats[i + 1] : null;
          const until = video ? Math.min(next ?? Infinity, beats[i] + Math.round(fps * (b.rect2 ? 1.2 : 0.7))) : next;
          return b.rect && <FocusBox key={i} box={b} a={a} at={beats[i]} until={until} k={fit.k} bound={(fit.c.x + fit.c.w) * fit.k} />;
        })}
      </div>
    </div>
  );
};
// 一行放得下的宽度：汉字算 1，英文数字算 0.55
const textW = (t = '') => [...String(t)].reduce((n, ch) => n + (ch.charCodeAt(0) < 256 ? 0.55 : 1), 0);
const Cards3 = ({s}) => {
  const B = beatsOf(s);
  const {p: pr, out, a, L} = useEnter(s, B.appear);
  const c = s.card;
  const stack = zoneFor(L, s).stack;
  // 横着排时卡片宽度按最长的那条字算，几张卡一样宽：字不在半中间折行
  const n = s.card.items.length;
  const wide = Math.max(300, Math.min(Math.round((L.canvas.width - 260) / n) - 36, Math.ceil(Math.max(...s.card.items.map(textW)) * 56 + 84)));
  return (
    <Center out={out} s={s}>
      <div style={{textAlign: 'center', opacity: pr, transform: L.motion.enter(pr)}}>
        {c.kicker && <Kicker>{c.kicker}</Kicker>}
        <Title size={72} style={{marginTop: 18}}>{c.title}</Title>
      </div>
      <div style={{display: 'flex', flexDirection: stack ? 'column' : 'row', gap: stack ? 26 : 36, marginTop: stack ? 48 : 64}}>
        {c.items.map((t, k) => <Cards3Item key={k} t={t} k={k} a={a} at={B.items[k]} stack={stack} wide={wide} />)}
      </div>
    </Center>
  );
};
const Cards3Item = ({t, k, a, at, stack, wide}) => {
  const L = useLook();
  const q = useItem(a, at);
  const num = <div style={{fontFamily: MONO, fontSize: 44, fontWeight: 700, color: L.p.accent}}>{String(k + 1).padStart(2, '0')}</div>;
  // 竖屏或窄区域：几张卡上下叠，编号和文字排成一行
  if (stack) {
    return (
      <Box style={{width: 800, padding: '30px 40px', display: 'flex', alignItems: 'center', gap: 30, opacity: q, transform: `${L.motion.enter(q)} rotate(${tiltOf(L) * (k - 1)}deg)`}}>
        {num}<Title size={56}>{t}</Title>
      </Box>
    );
  }
  return (
    <Box style={{width: wide || 360, padding: '34px 40px', opacity: q, transform: `${L.motion.enter(q)} rotate(${tiltOf(L) * (k - 1)}deg)`}}>
      {num}
      <Title size={56} style={{marginTop: 26}}>{t}</Title>
    </Box>
  );
};

const Window = ({s}) => {
  const B = beatsOf(s);
  const {p: pr, out, f, a, L} = useEnter(s, B.appear);
  const {p} = L;
  const c = s.card;
  const lines = c.lines || [];
  const hlAt = B.highlight ?? (B.focus ? B.focus[0] : 9999);
  const hl = useItem(a, hlAt);
  const zoom = c.zoom ? interpolate(f - a, [hlAt, hlAt + 12], [1, c.zoom], {...CLAMP, easing: Easing.out(Easing.cubic)}) : 1;
  const pl = useItem(a, B.pill ?? 9999);
  const full = L.portrait ? 960 : 1040;
  const fit = c.img ? mediaFit(L, s).fit : null;
  return (
    <Center out={out} s={s} media={!!c.img}>
      <Box style={{width: fit ? Math.max(fit.dw, 480) : full, overflow: 'hidden', opacity: pr, transform: `${L.motion.enter(pr)} scale(${zoom}) rotate(${tiltOf(L)}deg)`}}>
        <div style={{height: 56, display: 'flex', alignItems: 'center', padding: '0 22px', position: 'relative', borderBottom: `1px solid ${p.dark ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.06)'}`}}>
          {['#FF5F57', '#FEBC2E', '#28C840'].map((col) => <div key={col} style={{width: 16, height: 16, borderRadius: 8, background: col, marginRight: 10}} />)}
          <div style={{position: 'absolute', left: 0, right: 0, textAlign: 'center', fontSize: 26, fontWeight: 700, color: p.ink, fontFamily: L.font.body}}>{c.title}</div>
        </div>
        {fit && <div style={{display: 'flex', justifyContent: 'center'}}><Media s={s} fit={fit} /></div>}
        {lines.length > 0 && (
          <div style={{padding: '24px 40px 36px'}}>
            {lines.map((t, k) => <WindowLine key={k} t={t} k={k} a={a} at={B.lines[k]} on={c.highlight === k} hl={hl} />)}
          </div>
        )}
      </Box>
      {c.pill && <div style={{marginTop: 46}}><Pill q={pl}>{c.pill}</Pill></div>}
    </Center>
  );
};
const WindowLine = ({t, k, a, at, on, hl}) => {
  const L = useLook();
  const {p} = L;
  const q = useItem(a, at);
  const idle = p.dark ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.035)';
  return (
    <div style={{margin: '16px 0', padding: '22px 28px', borderRadius: 14, fontSize: 34, fontWeight: 500, color: p.ink, fontFamily: L.font.body,
      background: on ? `${p.accent}${hl > 0.5 ? '22' : '11'}` : idle, borderLeft: `6px solid ${on ? p.accent : 'transparent'}`,
      outline: on ? `3px solid ${p.accent}` : 'none', outlineOffset: 0, opacity: q, transform: `translateX(${(1 - q) * -30}px)`}}>{t}</div>
  );
};

const List = ({s}) => {
  const B = beatsOf(s);
  const {p: pr, out, a, L} = useEnter(s, B.appear);
  const c = s.card;
  return (
    <Center out={out} s={s}>
      <Box style={{width: 820, padding: '44px 56px', opacity: pr, transform: `${L.motion.enter(pr)} rotate(${tiltOf(L)}deg)`}}>
        <Title size={52}>{c.title}</Title>
        <div style={{height: 5, width: 90, borderRadius: 3, background: L.p.accent, margin: '22px 0 12px'}} />
        {c.items.map((t, k) => <ListItem key={k} t={t} k={k} a={a} at={B.items[k]} />)}
      </Box>
    </Center>
  );
};
const ListItem = ({t, k, a, at}) => {
  const L = useLook();
  const q = useItem(a, at);
  return (
    <div style={{display: 'flex', alignItems: 'center', gap: 22, margin: '26px 0', fontSize: 42, fontWeight: 700, color: L.p.ink, fontFamily: L.font.body, opacity: q, transform: `translateX(${(1 - q) * -30}px)`}}>
      <div style={{width: 48, height: 48, borderRadius: 24, background: L.p.accent, color: L.p.dark ? L.p.bg : '#fff', fontSize: 26, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: MONO}}>{k + 1}</div>
      {t}
    </div>
  );
};

const Stat = ({s}) => {
  const B = beatsOf(s);
  const {p: pr, out, f, a, L} = useEnter(s, B.appear);
  const {p} = L;
  const c = s.card;
  const v = interpolate(f, [a + 6, a + B.statEnd], [0, c.value], {...CLAMP, easing: Easing.out(Easing.cubic)});
  const shown = Number.isInteger(c.value) ? Math.round(v) : v.toFixed(1);
  return (
    <Center out={out} s={s}>
      <div style={{textAlign: 'center', opacity: pr, transform: L.motion.enter(pr)}}>
        {c.kicker && <Kicker>{c.kicker}</Kicker>}
        <Title size={56} style={{marginTop: 16}}>{c.title}</Title>
        <div style={{fontSize: 220, fontWeight: 900, lineHeight: 1.1, marginTop: 20, fontVariantNumeric: 'tabular-nums', fontFamily: L.font.title,
          background: `linear-gradient(90deg, ${p.accent}, ${p.accent2})`, WebkitBackgroundClip: 'text', color: 'transparent'}}>
          {shown}<span style={{fontSize: 80}}>{c.unit}</span></div>
        {c.note && <div style={{fontSize: 36, color: p.sub, fontWeight: 500, fontFamily: L.font.body}}>{c.note}</div>}
      </div>
    </Center>
  );
};

const Quote = ({s}) => {
  const {p: pr, out, L} = useEnter(s, 6);
  const c = s.card;
  // 短的引用（一句话）放大当主角；长的引用按正文排
  const short = [...c.text].length <= 12;
  return (
    <Center out={out} s={s}>
      <Box style={{width: short ? 'auto' : L.portrait ? 900 : 1100, maxWidth: L.portrait ? 940 : 1300, padding: short ? '60px 90px 56px' : '56px 70px', opacity: pr, transform: L.motion.enter(pr)}}>
        <div style={{fontFamily: L.font.title, fontWeight: 900, fontSize: short ? 150 : 110, lineHeight: 0.6, color: L.p.accent, opacity: 0.85, height: short ? 70 : 50}}>“</div>
        <Title size={short ? 96 : 52} style={{lineHeight: short ? 1.3 : 1.5}}>{c.text}</Title>
        {c.by && <div style={{fontSize: short ? 38 : 30, color: L.p.sub, marginTop: short ? 30 : 24, fontFamily: L.font.body}}>— {c.by}</div>}
      </Box>
    </Center>
  );
};

const PillCard = ({s}) => {
  const {p: pr, out} = useEnter(s, 6);
  return <Center out={out} s={s}><Pill q={pr} big>{s.card.text}</Pill></Center>;
};

// 截图：不带窗口边框，手机截图、长图都能放
const ImageCard = ({s}) => {
  const B = beatsOf(s);
  const {p: pr, out, a, L} = useEnter(s, B.appear);
  const c = s.card;
  const pl = useItem(a, B.pill ?? 9999);
  const {fit} = mediaFit(L, s);
  return (
    <Center out={out} s={s} media>
      {c.caption && <div style={{marginBottom: 22, opacity: pr}}><Kicker>{c.caption}</Kicker></div>}
      <Box style={{overflow: 'hidden', opacity: pr, transform: L.motion.enter(pr)}}><Media s={s} fit={fit} /></Box>
      {c.pill && <div style={{marginTop: 40}}><Pill q={pl}>{c.pill}</Pill></div>}
    </Center>
  );
};

// 录屏：素材尽量占满。横屏时给小头像让出一条，头像不压在录屏上
const ScreenCard = ({s}) => {
  const B = beatsOf(s);
  const {p: pr, out, a, L} = useEnter(s, B.appear);
  const {p} = L;
  const c = s.card;
  const pl = useItem(a, B.pill ?? 9999);
  const {fit, lane} = mediaFit(L, s);
  const pad = lane ? (L.avatarCfg.corner === 'top-right' ? {paddingRight: lane} : {paddingLeft: lane}) : null;
  return (
    <Center out={out} s={s} pad={pad} media>
      <div style={{position: 'relative', borderRadius: 16, overflow: 'hidden', background: '#000', opacity: pr, transform: s.cont ? 'none' : L.motion.enter(pr),
        border: `1px solid ${p.dark ? 'rgba(255,255,255,.18)' : 'rgba(0,0,0,.10)'}`, boxShadow: '0 26px 70px rgba(0,0,0,.26)'}}>
        <Media s={s} fit={fit} video />
        {c.label && (
          <div style={{position: 'absolute', left: 18, top: 18, padding: '8px 22px', borderRadius: 999, color: onAccent(p), fontSize: 28, fontFamily: L.font.sub, fontWeight: L.font.subWeight,
            background: `linear-gradient(90deg, ${p.accent}, ${p.accent2})`}}>{c.label}</div>
        )}
      </div>
      {c.pill && <div style={{marginTop: 36}}><Pill q={pl}>{c.pill}</Pill></div>}
    </Center>
  );
};

// ---------- 动作卡：把「发给它」「它生成」「从哪到哪」演出来，不是把字列出来 ----------
// 小图标（线条画）。流程卡的每一站、对话里的文件用
const ICON_PATHS = {
  doc: 'M6 2h9l5 5v15H6z M15 2v5h5 M9 13h7 M9 17h7',
  chat: 'M4 5h16v11H9l-5 4z M8 9h8 M8 12h5',
  ai: 'M12 3l2.2 6.3 6.3 2.2-6.3 2.2L12 20l-2.2-6.3L3.5 11.5l6.3-2.2z',
  web: 'M12 3a9 9 0 100 18 9 9 0 000-18z M3 12h18 M12 3c3 3 3 15 0 18 M12 3c-3 3-3 15 0 18',
  person: 'M12 12a4 4 0 100-8 4 4 0 000 8z M4 21c0-4 4-6 8-6s8 2 8 6',
  mail: 'M3 6h18v12H3z M3 6l9 7 9-7',
  clock: 'M12 3a9 9 0 100 18 9 9 0 000-18z M12 7v5l3 2',
  search: 'M11 5a6 6 0 100 12 6 6 0 000-12z M16 16l5 5',
  phone: 'M8 2h8a1 1 0 011 1v18a1 1 0 01-1 1H8a1 1 0 01-1-1V3a1 1 0 011-1z M11 18h2',
  check: 'M12 3a9 9 0 100 18 9 9 0 000-18z M8 12l3 3 5-6',
};
// 一句一条的小提示：半透明深色小条，浮在头顶上方；说到哪条换哪条，同一时刻只有一条
const StepMark = ({mark, k, size}) => {
  const L = useLook();
  const col = {ok: '#22A05A', no: '#E84848', maybe: '#E6961E'}[mark] || L.p.accent;
  return (
    <div style={{width: size, height: size, borderRadius: size / 2, background: col, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 900, fontSize: size * 0.55, fontFamily: '"Noto Sans SC", sans-serif'}}>
      {mark === 'ok' ? '✓' : mark === 'no' ? '✕' : mark === 'maybe' ? '?' : ICON_PATHS[mark] ? <Icon name={mark} size={size * 0.62} color="#fff" /> : k + 1}
    </div>
  );
};
const Steps = ({s}) => {
  const L = useLook();
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const o = s.overlay, B = beatsOf(s);
  const a = Math.round(s.from * fps), end = Math.round(s.to * fps);
  const fb = faceBoxOf(L);
  const {width: W} = L.canvas;
  const H = 150, bottom = fb ? Math.max(L.portrait ? 380 : 200, fb.y0 + 10) : 520;
  return (
    <>
      {o.items.map((x, k) => {
        const t0 = a + B.steps[k], t1 = k + 1 < o.items.length ? a + B.steps[k + 1] : end;
        if (f < t0 - 1 || f > t1 + 8) return null;
        const q = spring({frame: f - t0, fps, config: {damping: 14, stiffness: 180}});
        const gone = interpolate(f, [t1 - 2, t1 + 6], [1, 0], CLAMP);
        return (
          <div key={k} style={{position: 'absolute', left: 0, right: 0, top: bottom - H, height: H, display: 'flex', justifyContent: 'center', alignItems: 'center',
            opacity: q * gone, transform: `translateY(${(1 - q) * 30 - (1 - gone) * 26}px) scale(${0.9 + 0.1 * q})`}}>
            <div style={{display: 'flex', alignItems: 'center', gap: 22, padding: '18px 34px 18px 20px', borderRadius: 999, maxWidth: W - 100,
              background: 'rgba(14,17,26,.62)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', boxShadow: '0 10px 30px rgba(0,0,0,.25)'}}>
              <StepMark mark={x.mark || (o.items.length > 1 ? 'num' : 'ok')} k={k} size={64} />
              <div style={{display: 'flex', flexDirection: 'column'}}>
                <div style={{color: '#fff', fontFamily: L.font.sub, fontWeight: 900, fontSize: 46, lineHeight: 1.15, whiteSpace: 'nowrap'}}>{x.text}</div>
                {x.sub && <div style={{color: 'rgba(255,255,255,.78)', fontFamily: '"Noto Sans SC", sans-serif', fontWeight: 500, fontSize: 30, marginTop: 4, whiteSpace: 'nowrap'}}>{x.sub}</div>}
              </div>
              {o.items.length > 1 && <div style={{color: 'rgba(255,255,255,.55)', fontFamily: MONO, fontSize: 24, marginLeft: 6, alignSelf: 'flex-end'}}>{k + 1}/{o.items.length}</div>}
            </div>
          </div>
        );
      })}
    </>
  );
};

const Icon = ({name, size, color}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={ICON_PATHS[name] || ICON_PATHS.check} /></svg>
);

// 对话：你发一句话 / 一个文件，对方回复。你的话是一个字一个字打出来的，文件是飞进去的
const ChatBubble = ({m, a, at}) => {
  const L = useLook();
  const {p} = L;
  const f = useCurrentFrame();
  const q = useItem(a, at);
  const me = m.from === 'me';
  const base = {alignSelf: me ? 'flex-end' : 'flex-start', maxWidth: '82%', opacity: q};
  if (m.file) {
    // 文件：从下面飞上来落进对话里
    return (
      <div style={{...base, display: 'flex', alignItems: 'center', gap: 20, padding: '20px 30px 20px 22px', borderRadius: 22, background: p.dark ? 'rgba(255,255,255,.10)' : '#fff',
        border: `2px solid ${p.accent}`, boxShadow: `0 12px 30px ${p.accent}33`, transform: `translate(${(1 - q) * (me ? 90 : -90)}px, ${(1 - q) * 170}px) rotate(${(1 - q) * (me ? 10 : -10)}deg) scale(${0.8 + 0.2 * q})`}}>
        <div style={{width: 68, height: 68, borderRadius: 16, background: `${p.accent}1F`, display: 'flex', alignItems: 'center', justifyContent: 'center'}}><Icon name="doc" size={42} color={p.accent} /></div>
        <div style={{fontFamily: L.font.body, fontWeight: 700, fontSize: 36, color: p.ink}}>{m.file}</div>
      </div>
    );
  }
  const chars = [...m.text];
  const shown = me ? Math.round(interpolate(f - a - at, [0, Math.min(22, chars.length * 1.3)], [0, chars.length], CLAMP)) : chars.length;
  return (
    <div style={{...base, padding: '20px 30px', borderRadius: 26, borderBottomRightRadius: me ? 8 : 26, borderBottomLeftRadius: me ? 26 : 8, fontFamily: L.font.body, fontWeight: 500, fontSize: 38, lineHeight: 1.4,
      color: me ? onAccent(p) : p.ink, background: me ? `linear-gradient(135deg, ${p.accent}, ${p.accent2})` : p.dark ? 'rgba(255,255,255,.10)' : '#EEF1F6', transform: `translateY(${(1 - q) * 26}px) scale(${0.96 + 0.04 * q})`}}>
      {chars.slice(0, shown).join('')}<span style={{opacity: 0}}>{chars.slice(shown).join('')}</span>
    </div>
  );
};
const Chat = ({s}) => {
  const B = beatsOf(s);
  const {p: pr, out, a, L} = useEnter(s, B.appear);
  const {p} = L;
  const c = s.card;
  const pl = useItem(a, B.pill ?? 9999);
  return (
    <Center out={out} s={s}>
      <Box style={{width: L.portrait ? 900 : 980, overflow: 'hidden', opacity: pr, transform: L.motion.enter(pr)}}>
        <div style={{height: 88, display: 'flex', alignItems: 'center', gap: 18, padding: '0 30px', borderBottom: `1px solid ${p.dark ? 'rgba(255,255,255,.10)' : 'rgba(0,0,0,.07)'}`}}>
          <div style={{width: 48, height: 48, borderRadius: 24, background: `linear-gradient(135deg, ${p.accent}, ${p.accent2})`, display: 'flex', alignItems: 'center', justifyContent: 'center'}}><Icon name="ai" size={30} color={onAccent(p)} /></div>
          <div style={{fontFamily: L.font.body, fontWeight: 700, fontSize: 32, color: p.ink}}>{c.title || 'AI 助手'}</div>
        </div>
        <div style={{display: 'flex', flexDirection: 'column', gap: 22, padding: '32px 32px 40px'}}>
          {c.messages.map((m, k) => <ChatBubble key={k} m={m} a={a} at={B.items[k]} />)}
        </div>
      </Box>
      {c.pill && <div style={{marginTop: 40}}><Pill q={pl}>{c.pill}</Pill></div>}
    </Center>
  );
};

// 流程：东西依次经过几站，说到哪一站亮哪一站，中间的线跟着走过去
const FlowNode = ({t, icon, k, a, at, last, row}) => {
  const L = useLook();
  const {p} = L;
  const f = useCurrentFrame();
  const q = useItem(a, at);
  // 刚亮起来的那一站最显眼，后一站亮了它就收一点
  const on = f - a >= at && (last === null || f - a < last);
  return (
    <div style={{display: 'flex', flexDirection: row ? 'column' : 'row', alignItems: 'center', gap: row ? 18 : 30, opacity: q, transform: `scale(${(0.8 + 0.2 * q) * (on ? 1.06 : 1)})`, width: row ? 260 : 640}}>
      <div style={{width: 138, height: 138, flexShrink: 0, borderRadius: 38, display: 'flex', alignItems: 'center', justifyContent: 'center', background: on ? `linear-gradient(135deg, ${p.accent}, ${p.accent2})` : p.card,
        border: `3px solid ${on ? 'transparent' : `${p.accent}55`}`, boxShadow: on ? `0 18px 44px ${p.accent}66` : '0 10px 28px rgba(0,0,0,.08)'}}>
        {icon ? <Icon name={icon} size={76} color={on ? onAccent(p) : p.accent} /> : <div style={{fontFamily: MONO, fontWeight: 700, fontSize: 58, color: on ? onAccent(p) : p.accent}}>{k + 1}</div>}
      </div>
      <Title size={row ? Math.min(40, Math.floor(250 / Math.max(1, textW(t)))) : 52} style={{textAlign: row ? 'center' : 'left', whiteSpace: row ? 'nowrap' : 'normal'}}>{t}</Title>
    </div>
  );
};
const FlowLink = ({a, at, row}) => {
  const {p} = useLook();
  const f = useCurrentFrame();
  // 线比下一站早一点点走到
  const q = interpolate(f - a, [at - 10, at], [0, 1], CLAMP);
  const len = row ? 110 : 64;
  return (
    <div style={{position: 'relative', width: row ? len : 138, height: row ? 138 : len, flexShrink: 0, alignSelf: row ? 'flex-start' : 'flex-start'}}>
      <div style={{position: 'absolute', left: row ? 0 : 66, top: row ? 66 : 0, width: row ? len : 6, height: row ? 6 : len, borderRadius: 3, background: `${p.accent}2E`}} />
      <div style={{position: 'absolute', left: row ? 0 : 66, top: row ? 66 : 0, width: row ? len * q : 6, height: row ? 6 : len * q, borderRadius: 3, background: p.accent}} />
      <div style={{position: 'absolute', left: row ? len * q - 9 : 60, top: row ? 60 : len * q - 9, width: 18, height: 18, borderRadius: 9, background: p.accent, opacity: q > 0 && q < 1 ? 1 : 0, boxShadow: `0 0 16px ${p.accent}`}} />
    </div>
  );
};
const Flow = ({s}) => {
  const B = beatsOf(s);
  const {p: pr, out, a, L} = useEnter(s, B.appear);
  const c = s.card;
  const pl = useItem(a, B.pill ?? 9999);
  const row = !zoneFor(L, s).stack;
  return (
    <Center out={out} s={s}>
      {c.title && <div style={{opacity: pr, transform: L.motion.enter(pr), marginBottom: row ? 56 : 44}}><Title size={60}>{c.title}</Title></div>}
      <div style={{display: 'flex', flexDirection: row ? 'row' : 'column', alignItems: 'flex-start', opacity: pr}}>
        {c.steps.map((t, k) => (
          <React.Fragment key={k}>
            {k > 0 && <FlowLink a={a} at={B.items[k]} row={row} />}
            <FlowNode t={t} icon={c.icons && c.icons[k]} k={k} a={a} at={B.items[k]} last={k + 1 < B.items.length ? B.items[k + 1] : null} row={row} />
          </React.Fragment>
        ))}
      </div>
      {c.pill && <div style={{marginTop: 50}}><Pill q={pl}>{c.pill}</Pill></div>}
    </Center>
  );
};

// 文档：一页纸，光扫一遍（「它在读」），划出几条重点，最后盖上结果
const DocMark = ({t, a, at}) => {
  const L = useLook();
  const {p} = L;
  const q = useItem(a, at);
  return (
    <div style={{position: 'relative', height: 62, margin: '10px 0', display: 'flex', alignItems: 'center'}}>
      <div style={{position: 'absolute', left: -14, top: 0, bottom: 0, width: `calc(${100 * q}% + 28px)`, borderRadius: 10, background: `${p.accent}2B`, borderLeft: `6px solid ${p.accent}`}} />
      <div style={{position: 'relative', fontFamily: L.font.body, fontWeight: 700, fontSize: 38, color: p.ink, opacity: q, paddingLeft: 12}}>{t}</div>
    </div>
  );
};
const Doc = ({s}) => {
  const B = beatsOf(s);
  const {p: pr, out, f, a, L} = useEnter(s, B.appear);
  const {p} = L;
  const c = s.card;
  const marks = c.marks || [];
  const st = useItem(a, B.stamp ?? 9999);
  const bar = p.dark ? 'rgba(255,255,255,.14)' : 'rgba(20,30,60,.10)';
  const gray = (w, k) => <div key={`g${k}`} style={{height: 18, width: `${w}%`, borderRadius: 9, background: bar, margin: '20px 0'}} />;
  // 重点穿插在灰色的「正文」中间
  const rows = [gray(92, 0), gray(74, 1)];
  marks.forEach((t, k) => { rows.push(<DocMark key={`m${k}`} t={t} a={a} at={B.items[k]} />); rows.push(gray(k % 2 ? 88 : 66, 10 + k)); });
  while (rows.length < 8) rows.push(gray(rows.length % 2 ? 80 : 58, 20 + rows.length));
  const scan = c.scan ? interpolate(f - a, [B.appear + 6, B.appear + 44], [0, 1], CLAMP) : -1;
  return (
    <Center out={out} s={s}>
      <Box style={{position: 'relative', width: L.portrait ? 760 : 720, padding: '50px 56px 46px', overflow: 'hidden', opacity: pr, transform: L.motion.enter(pr)}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 18}}>
          <Icon name="doc" size={52} color={p.accent} />
          <Title size={52}>{c.title}</Title>
        </div>
        <div style={{height: 5, width: 100, borderRadius: 3, background: p.accent, margin: '22px 0 14px'}} />
        {rows}
        {scan > 0 && scan < 1 && (
          <div style={{position: 'absolute', left: 0, right: 0, top: `${scan * 100}%`, height: 90, marginTop: -90, background: `linear-gradient(180deg, ${p.accent}00, ${p.accent}40)`, borderBottom: `4px solid ${p.accent}`}} />
        )}
        {c.stamp && (
          <div style={{position: 'absolute', right: 44, bottom: 40, padding: '10px 26px', borderRadius: 14, border: `6px solid ${p.accent}`, color: p.accent, background: `${p.card}`, fontFamily: L.font.title, fontWeight: 900, fontSize: 50,
            opacity: st, transform: `rotate(-8deg) scale(${1.7 - 0.7 * st})`}}>{c.stamp}</div>
        )}
      </Box>
    </Center>
  );
};

// 对比 PK：左右（竖屏窄区可上下）对冲对比两套方案 + 中间 VS 徽章冲击落位
const CompareSide = ({side, a, atHead, atItems, narrow}) => {
  const L = useLook();
  const {p} = L;
  const q = useItem(a, atHead);
  const tone = side.tone || 'neutral';
  const col = tone === 'bad' ? '#E84848' : tone === 'good' ? '#1FA968' : p.accent;
  const mark = tone === 'bad' ? '✕' : tone === 'good' ? '✓' : '•';
  return (
    <Box style={{width: narrow ? 820 : 540, padding: narrow ? '26px 34px' : '34px 38px', borderTop: `8px solid ${col}`, opacity: q, transform: `${L.motion.enter(q)}`}}>
      <div style={{display: 'flex', alignItems: 'center', gap: 14, marginBottom: 18}}>
        <div style={{width: 44, height: 44, borderRadius: 22, background: col, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 24, flexShrink: 0}}>{mark}</div>
        <Title size={narrow ? 42 : 44} style={{color: col}}>{side.label}</Title>
      </div>
      {(side.items || []).map((t, k) => {
        const iq = useItem(a, (atItems && atItems[k]) ?? (atHead + 8 + k * 8));
        return (
          <div key={k} style={{display: 'flex', alignItems: 'center', gap: 14, margin: narrow ? '12px 0' : '18px 0', fontFamily: L.font.body, fontWeight: 700, fontSize: narrow ? 32 : 34, color: p.ink, opacity: iq, transform: `translateX(${(1 - iq) * -24}px)`}}>
            <span style={{color: col, fontWeight: 900}}>{mark}</span>
            <span>{t}</span>
          </div>
        );
      })}
    </Box>
  );
};
const Compare = ({s}) => {
  const B = beatsOf(s);
  const {p: pr, out, a, L} = useEnter(s, B.appear);
  const {p} = L;
  const c = s.card;
  const vsQ = useItem(a, B.vs ?? 24);
  const pl = useItem(a, B.pill ?? 9999);
  const narrow = zoneFor(L, s).stack;
  return (
    <Center out={out} s={s}>
      {c.title && <div style={{textAlign: 'center', marginBottom: narrow ? 26 : 42, opacity: pr, transform: L.motion.enter(pr)}}><Title size={narrow ? 56 : 64}>{c.title}</Title></div>}
      <div style={{position: 'relative', display: 'flex', flexDirection: narrow ? 'column' : 'row', alignItems: 'center', gap: narrow ? 20 : 38}}>
        <CompareSide side={c.left} a={a} atHead={B.left ?? 10} atItems={B.leftItems} narrow={narrow} />
        <div style={{width: narrow ? 88 : 96, height: narrow ? 88 : 96, borderRadius: 999, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: `linear-gradient(135deg, ${p.accent}, ${p.accent2})`, color: onAccent(p), fontFamily: MONO, fontWeight: 900, fontSize: 34,
          boxShadow: `0 12px 34px ${p.accent}66`, opacity: vsQ, transform: `scale(${1.5 - 0.5 * vsQ}) rotate(${(1 - vsQ) * -16}deg)`, zIndex: 2}}>
          {c.vs || 'VS'}
        </div>
        <CompareSide side={c.right} a={a} atHead={B.right ?? 30} atItems={B.rightItems} narrow={narrow} />
      </div>
      {c.pill && <div style={{marginTop: narrow ? 28 : 42}}><Pill q={pl}>{c.pill}</Pill></div>}
    </Center>
  );
};

// 数据图：柱状图（bar）或折线趋势图（line），带弹簧生长 + 数字跳动 + 重点高亮
const ChartBar = ({d, k, maxV, a, at, unit, barW}) => {
  const L = useLook();
  const {p} = L;
  const q = useItem(a, at);
  const ratio = Math.max(0.08, Math.abs(d.value) / Math.max(1e-6, maxV));
  const maxH = L.portrait ? 290 : 275;
  const h = Math.round(maxH * ratio * q);
  const shown = Number.isInteger(d.value) ? Math.round(d.value * q) : (d.value * q).toFixed(1);
  const hi = !!d.highlight;
  const fill = hi ? `linear-gradient(180deg, ${p.accent2}, ${p.accent})` : (p.dark ? 'rgba(255,255,255,.22)' : 'rgba(30,45,80,.18)');
  return (
    <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', width: barW}}>
      <div style={{height: maxH + 64, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', width: '100%'}}>
        <div style={{fontFamily: MONO, fontWeight: 900, fontSize: hi ? 42 : 34, color: hi ? p.accent : p.ink, marginBottom: 10, opacity: q}}>
          {shown}{unit || ''}
        </div>
        <div style={{width: '70%', height: h, borderRadius: '14px 14px 4px 4px', background: fill,
          boxShadow: hi ? `0 12px 32px ${p.accent}55` : 'none'}} />
      </div>
      <div style={{marginTop: 16, fontFamily: L.font.body, fontWeight: hi ? 900 : 700, fontSize: 28, color: hi ? p.ink : p.sub, textAlign: 'center', lineHeight: 1.25}}>{d.label}</div>
    </div>
  );
};
const Chart = ({s}) => {
  const B = beatsOf(s);
  const {p: pr, out, f, a, L} = useEnter(s, B.appear);
  const {p} = L;
  const c = s.card;
  const data = c.data || [];
  const maxV = Math.max(...data.map((d) => Math.abs(d.value)), 1);
  const pl = useItem(a, B.pill ?? 9999);
  const isLine = c.kind === 'line';
  const boxW = L.portrait ? 880 : 1060;
  const barW = Math.min(200, Math.floor((boxW - 120) / Math.max(2, data.length)));
  // 折线图几何点位
  const svgW = boxW - 120, svgH = L.portrait ? 340 : 380, padX = 70, padY = 54;
  const minV = Math.min(...data.map((d) => d.value), 0);
  const spanV = Math.max(1e-6, Math.max(...data.map((d) => d.value)) - minV);
  const pts = data.map((d, k) => ({
    x: padX + (data.length === 1 ? 0 : (k / (data.length - 1)) * (svgW - padX * 2)),
    y: svgH - padY - ((d.value - minV) / spanV) * (svgH - padY * 2),
    d, at: (B.items && B.items[k]) ?? (16 + k * 10),
  }));
  const lineP = isLine ? interpolate(f - a, [B.appear + 6, ((B.items && B.items[B.items.length - 1]) || 40) + 12], [0, 1], CLAMP) : 0;
  return (
    <Center out={out} s={s} media>
      <Box style={{width: boxW, padding: L.portrait ? '32px 38px 28px' : '34px 52px 30px', opacity: pr, transform: L.motion.enter(pr)}}>
        <Title size={L.portrait ? 46 : 48} style={{textAlign: 'center', marginBottom: 16}}>{c.title}</Title>
        {!isLine ? (
          <div style={{display: 'flex', justifyContent: 'space-around', alignItems: 'flex-end', borderBottom: `3px solid ${p.dark ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.10)'}`, paddingBottom: 6}}>
            {data.map((d, k) => <ChartBar key={k} d={d} k={k} maxV={maxV} a={a} at={(B.items && B.items[k]) ?? (16 + k * 10)} unit={c.unit} barW={barW} />)}
          </div>
        ) : (
          <div style={{position: 'relative', width: svgW, height: svgH + 54, margin: '0 auto'}}>
            <svg width={svgW} height={svgH} style={{overflow: 'visible'}}>
              {[0.25, 0.5, 0.75, 1].map((g) => <line key={g} x1={padX} x2={svgW - padX} y1={svgH - padY - g * (svgH - padY * 2)} y2={svgH - padY - g * (svgH - padY * 2)} stroke={p.dark ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.07)'} strokeDasharray="8 8" strokeWidth="2" />)}
              {pts.slice(1).map((pt, k) => {
                const prev = pts[k];
                const seg = interpolate(lineP * (pts.length - 1), [k, k + 1], [0, 1], CLAMP);
                if (seg <= 0) return null;
                return <line key={k} x1={prev.x} y1={prev.y} x2={prev.x + (pt.x - prev.x) * seg} y2={prev.y + (pt.y - prev.y) * seg} stroke={p.accent} strokeWidth="8" strokeLinecap="round" />;
              })}
              {pts.map((pt, k) => {
                const q = useItem(a, pt.at);
                const hi = !!pt.d.highlight;
                return (
                  <g key={k} opacity={q}>
                    <circle cx={pt.x} cy={pt.y} r={(hi ? 16 : 11) * q} fill={hi ? p.accent2 : p.accent} stroke={p.card} strokeWidth="4" />
                    <text x={pt.x} y={pt.y - 24} textAnchor="middle" fill={hi ? p.accent : p.ink} fontSize={hi ? 38 : 30} fontWeight="900" fontFamily={MONO}>{pt.d.value}{c.unit || ''}</text>
                  </g>
                );
              })}
            </svg>
            <div style={{display: 'flex', justifyContent: 'space-between', padding: `8px ${padX - 30}px 0`}}>
              {pts.map((pt, k) => <div key={k} style={{width: 140, textAlign: 'center', fontFamily: L.font.body, fontWeight: pt.d.highlight ? 900 : 700, fontSize: 26, color: pt.d.highlight ? p.ink : p.sub}}>{pt.d.label}</div>)}
            </div>
          </div>
        )}
      </Box>
      {c.pill && <div style={{marginTop: 34}}><Pill q={pl}>{c.pill}</Pill></div>}
    </Center>
  );
};

const CARDS = {cards3: Cards3, window: Window, list: List, stat: Stat, quote: Quote, pill: PillCard, image: ImageCard, screen: ScreenCard, chat: Chat, flow: Flow, doc: Doc, compare: Compare, chart: Chart};

// ---------- 叠在全屏口播上的元素：放在头像的对侧 ----------
// 竖屏：一律放左边（右边是点赞评论那列），章节卡和便签放在胸前，不挡脸
// 截图浮在人像上：几张一起弹出来（错开一点点），白边圆角，不压脸
const PicOne = ({x, w, h, a, at, k, out}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const L = useLook();
  const q = spring({frame: f - a - at - k * 4, fps, config: L.motion.spring});
  const m = x.media || {width: w, height: h};
  const c = x.crop ? {x: x.crop[0], y: x.crop[1], w: x.crop[2], h: x.crop[3]} : {x: 0, y: 0, w: m.width, h: m.height};
  const kk = w / c.w;
  return (
    <div style={{position: 'relative', width: w, height: h, borderRadius: 14, overflow: 'hidden', boxShadow: '0 14px 36px rgba(0,0,0,.28), 0 2px 6px rgba(0,0,0,.12)',
      opacity: q * out, transform: `translateY(${(1 - q) * 40}px) scale(${0.9 + 0.1 * q})`}}>
      <Img src={staticFile(x.img)} style={{position: 'absolute', left: -c.x * kk, top: -c.y * kk, width: m.width * kk, height: m.height * kk, maxWidth: 'none'}} />
    </div>
  );
};
const PicGroup = ({items, a, at, out, fan}) => {
  const L = useLook();
  const pl = picsPlace(L, items);
  // fan：几张叠着摊开、各自歪一点，每张能比并排时大不少（适合开头「砸」几张封面）
  if (fan && items.length > 1) {
    const {width: W} = L.canvas;
    // 尽量靠上：底边别压到头发，露出头顶
    const n = items.length, w = W * (n === 2 ? 0.5 : 0.42), step = (W - 70 - w) / (n - 1);
    return (
      <>
        {items.map((x, k) => {
          const m = x.media || {width: 3, height: 4};
          const ar = x.crop ? x.crop[2] / x.crop[3] : m.width / m.height, h = w / ar;
          const rot = (k - (n - 1) / 2) * 7;
          return (
            <div key={k} style={{position: 'absolute', left: 35 + step * k, top: (L.portrait ? 95 : 30) + Math.abs(k - (n - 1) / 2) * 30, transform: `rotate(${rot}deg)`, zIndex: k}}>
              <PicOne x={x} w={w} h={h} a={a} at={at} k={k} out={out} />
            </div>
          );
        })}
      </>
    );
  }
  return (
    <div style={{position: 'absolute', left: pl.left, top: pl.top, display: 'flex', gap: pl.gap, alignItems: 'center'}}>
      {items.map((x, k) => <PicOne key={k} x={x} w={pl.ws[k]} h={pl.h} a={a} at={at} k={k} out={out} />)}
    </div>
  );
};
const Pics = ({s}) => {
  const L = useLook();
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const o = s.overlay, B = beatsOf(s);
  const a = Math.round(s.from * fps);
  const end = interpolate(f, [s.to * fps - L.handoff * fps, s.to * fps], [1, 0], CLAMP);
  // 有第二组：第一组在换的那一刻淡出，第二组接着弹出来
  const swap = o.thenItems ? interpolate(f - a, [B.picsThen - 5, B.picsThen], [1, 0], CLAMP) : 1;
  return (
    <>
      <PicGroup items={o.items} a={a} at={B.pics ?? 4} out={end * swap} fan={o.layout === 'fan'} />
      {o.thenItems && <PicGroup items={o.thenItems} a={a} at={B.picsThen} out={end} />}
    </>
  );
};

// 背后大字：有抠像文件 matte 时压在人头背后被人遮住一截；没有 matte 时自动贴在头顶上方，不挡脸
const BehindText = ({s, hasMatte}) => {
  const L = useLook();
  const {p} = L;
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const B = beatsOf(s);
  const o = s.overlay;
  const at = B.behind ?? 4;
  const q = spring({frame: f - s.from * fps - at, fps, config: {damping: 12, stiffness: 230}});
  const out = interpolate(f, [s.to * fps - L.handoff * fps, s.to * fps], [1, 0], CLAMP);
  const fb = faceBoxOf(L);
  const chars = [...String(o.text || '')].length;
  const size = L.portrait
    ? Math.min(200, Math.round(920 / Math.max(3, chars)))
    : (hasMatte ? Math.min(230, Math.round(1450 / Math.max(4, chars))) : Math.min(132, Math.round(1100 / Math.max(4, chars))));
  // 有抠像时落在人物肩头背后（视觉最炸）；无抠像时竖屏放头顶上方，横屏贴顶部安全区防压头
  const top = hasMatte
    ? (fb ? Math.max(140, Math.round(fb.y0 - size * 0.25)) : (L.portrait ? 340 : 120))
    : (L.portrait ? (fb ? Math.max(210, Math.round(fb.y0 - size - 36)) : 220) : 96);
  return (
    <div style={{position: 'absolute', left: 0, right: 0, top, textAlign: 'center', pointerEvents: 'none', opacity: q * out, transform: `scale(${1.22 - 0.22 * q})`}}>
      {o.sub && <div style={{fontFamily: L.font.sub, fontWeight: 900, fontSize: L.portrait ? 38 : 42, letterSpacing: 6, color: p.keyword, marginBottom: 8, textShadow: '0 4px 18px rgba(0,0,0,.6)'}}>{o.sub}</div>}
      <div style={{fontFamily: L.font.title, fontWeight: 900, fontSize: size, lineHeight: 1.05, letterSpacing: 4,
        // 深色描边：人身后是白墙、浅色背景时白字也看得清
        color: '#FFFFFF', WebkitTextStroke: `${Math.max(4, Math.round(size * 0.045))}px rgba(10,14,26,.88)`, paintOrder: 'stroke fill',
        textShadow: `0 12px 44px rgba(0,0,0,.55), 0 0 32px ${p.accent}55`}}>{o.text}</div>
    </div>
  );
};

const Overlay = ({s, corner, hasMatte}) => {
  if (s.overlay.type === 'pics') return <Pics s={s} />;
  if (s.overlay.type === 'steps') return <Steps s={s} />;
  if (s.overlay.type === 'behind') return hasMatte ? null : <BehindText s={s} hasMatte={false} />;
  return <OverlayCard s={s} corner={corner} />;
};
const OverlayCard = ({s, corner}) => {
  const {p: pr, out, L} = useEnter(s, beatsOf(s).ov ?? 4);
  const {p} = L;
  const o = s.overlay;
  // 位置按脸来定：头顶上方或胸口，不压脸（layout.js 的 overlayPlace）
  const away = overlayPlace(L, o, corner).style;
  if (o.type === 'chapter') {
    return (
      <div style={{position: 'absolute', ...away, opacity: pr * out, transform: L.motion.enter(pr)}}>
        <Box solid style={{padding: '26px 40px 30px'}}>
          <Kicker>{o.part}</Kicker>
          <Title size={72} style={{marginTop: 10}}>{o.title}</Title>
          <div style={{height: 7, borderRadius: 4, marginTop: 16, width: `${100 * pr}%`, background: `linear-gradient(90deg, ${p.accent}, ${p.accent2})`}} />
        </Box>
      </div>
    );
  }
  if (o.type === 'note') {
    return (
      <div style={{position: 'absolute', ...away, opacity: pr * out, transform: `${L.motion.enter(pr)} rotate(-2deg)`}}>
        <Box solid style={{padding: '24px 34px'}}><Title size={46}>{o.text}</Title></Box>
      </div>
    );
  }
  return (
    <div style={{position: 'absolute', ...away, padding: '12px 28px', borderRadius: 999, color: onAccent(p), fontSize: 34,
      fontFamily: L.font.sub, fontWeight: L.font.subWeight, background: `linear-gradient(90deg, ${p.accent}, ${p.accent2})`, opacity: pr * out}}>{o.text}</div>
  );
};

// ---------- 人：全屏口播时铺满，图卡段落时缩成角上的小头像 ----------
// 两种状态之间是同一个画面缩过去 / 放大回来，不是两层画面淡入淡出：观众看得出「还是这个人」，更连贯。
// m：0 = 全屏，1 = 小头像
const Presenter = ({m, opacity, talk, avatar}) => {
  const L = useLook();
  const A = L.avatar;
  const {crop, source, full} = L.layout;
  const {width: W, height: H} = L.canvas;
  const e = m < 0.5 ? 4 * m * m * m : 1 - Math.pow(-2 * m + 2, 3) / 2;
  const mix = (a, b) => a + (b - a) * e;
  const ax = avatar.corner === 'top-right' ? W - avatar.margin - A.w : avatar.margin, ay = L.portrait ? 190 : avatar.margin;
  const fw = source.width * full.k, fh = source.height * full.k;         // 全屏时原片铺多大
  const ah = A.h / crop.scale, aw = ah * source.width / source.height;   // 头像里原片铺多大
  const ring = L.p.dark ? L.p.accent : '#fff';
  const round = A.radius === '50%' ? `${mix(0, A.w / 2)}px / ${mix(0, A.h / 2)}px` : `${mix(0, A.radius)}px`;
  return (
    <div style={{position: 'absolute', left: mix(0, ax), top: mix(0, ay), width: mix(W, A.w), height: mix(H, A.h), overflow: 'hidden', borderRadius: round, opacity, background: ring,
      boxShadow: `0 0 0 ${5 * e}px ${ring}, 0 14px 40px rgba(0,0,0,${0.22 * e})`}}>
      <OffthreadVideo src={staticFile(talk)} style={{position: 'absolute', maxWidth: 'none', left: mix(-full.px * (fw - W), A.w / 2 - crop.x * aw), top: mix(-full.py * (fh - H), A.h / 2 - crop.y * ah), width: mix(fw, aw), height: mix(fh, ah)}} />
    </div>
  );
};

// ---------- 小头像（淡入淡出的旧做法：config.js 里 handoffStyle: 'fade' 时用） ----------
const Avatar = ({opacity, talk, avatar}) => {
  const L = useLook();
  const A = L.avatar;
  const {crop, source} = L.layout;
  const vh = A.h / crop.scale, vw = vh * source.width / source.height;
  const side = avatar.corner === 'top-right' ? {right: avatar.margin} : {left: avatar.margin};
  const top = L.portrait ? 190 : avatar.margin;
  const ring = L.p.dark ? L.p.accent : '#fff';
  const shape = A.clip ? {clipPath: A.clip} : {borderRadius: A.radius, border: `5px solid ${ring}`, boxShadow: '0 14px 40px rgba(0,0,0,.22)'};
  return (
    <div style={{position: 'absolute', top, ...side, width: A.w, height: A.h, overflow: 'hidden', opacity, background: ring, ...shape}}>
      <OffthreadVideo src={staticFile(talk)} muted
        style={{position: 'absolute', width: vw, height: vh, left: A.w / 2 - crop.x * vw, top: A.h / 2 - crop.y * vh}} />
    </div>
  );
};

// ---------- 字幕：[关键词] 上色 ----------
// stroke 粗描边 ／ box 色块底 ／ shadow 投影 ／ soft 细字软描边（不挤）／ band 通栏底条（中间深、两侧淡出）
const SUB_LOOKS = {
  stroke: {color: '#fff', WebkitTextStroke: '7px rgba(12,18,32,.88)', paintOrder: 'stroke fill'},
  box: {color: '#fff', background: 'rgba(14,14,20,.78)', padding: '6px 24px', borderRadius: 10},
  shadow: {color: '#fff', WebkitTextStroke: '4px rgba(20,20,24,.6)', paintOrder: 'stroke fill', textShadow: '0 3px 14px rgba(0,0,0,.45)'},
  soft: {color: '#fff', fontWeight: 700, letterSpacing: 4, WebkitTextStroke: '3px rgba(10,14,24,.55)', paintOrder: 'stroke fill', textShadow: '0 0 10px rgba(0,0,0,.6), 0 2px 5px rgba(0,0,0,.5)'},
  band: {color: '#fff', fontWeight: 700, letterSpacing: 1},
};
const Subtitle = ({subs, size, bottom}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const L = useLook();
  const t = f / fps;
  const cur = subs.find((s) => t >= s.from && t < s.to);
  if (!cur) return null;
  const kw = L.p.keyword;
  // kinetic：逐词动态高亮（当前说到哪几个字就放大弹出+亮色强调）
  if (L.subtitle === 'kinetic') {
    const raw = cur.text.replace(/[[\]]/g, '');
    const tokens = cur.words && cur.words.length
      ? cur.words.map((w) => ({text: w[0], a: w[1], b: w[2]}))
      : (() => {
        const segs = raw.match(/[A-Za-z0-9_.+-]+|[\u4e00-\u9fff]{1,2}|[^\s]/g) || [raw];
        const total = segs.reduce((n, x) => n + x.length, 0) || 1;
        let acc = 0;
        return segs.map((seg) => {
          const a = cur.from + (acc / total) * (cur.to - cur.from);
          acc += seg.length;
          const b = cur.from + (acc / total) * (cur.to - cur.from);
          return {text: seg, a, b};
        });
      })();
    return (
      <div style={{position: 'absolute', bottom, left: L.portrait ? 60 : 80, right: L.portrait ? 60 : 80, textAlign: 'center', lineHeight: 1.45, textWrap: 'balance'}}>
        <span style={{fontSize: size, fontFamily: L.font.sub, fontWeight: L.font.subWeight, letterSpacing: 1}}>
          {tokens.map((tk, i) => {
            const active = t >= tk.a && t < tk.b;
            const past = t >= tk.b;
            const pop = active ? spring({frame: Math.max(0, f - tk.a * fps), fps, config: {damping: 12, stiffness: 260}}) : 0;
            return (
              <span key={i} style={{display: 'inline-block', padding: '0 2px',
                color: active ? kw : past ? '#FFFFFF' : 'rgba(255,255,255,.58)',
                WebkitTextStroke: '7px rgba(10,14,26,.92)', paintOrder: 'stroke fill',
                textShadow: active ? `0 0 24px ${kw}88, 0 4px 16px rgba(0,0,0,.6)` : '0 3px 12px rgba(0,0,0,.5)',
                transform: active ? `scale(${1 + 0.14 * pop}) translateY(${-5 * pop}px)` : 'scale(1)'}}>
                {tk.text}
              </span>
            );
          })}
        </span>
      </div>
    );
  }
  const parts = cur.text.split(/(\[[^\]]+\])/);
  const look = SUB_LOOKS[L.subtitle] || SUB_LOOKS.stroke;
  const band = L.subtitle === 'band' ? {background: 'linear-gradient(90deg, rgba(8,10,16,0), rgba(8,10,16,.86) 24%, rgba(8,10,16,.86) 76%, rgba(8,10,16,0))', padding: '10px 0'} : null;
  return (
    <div style={{position: 'absolute', bottom, left: L.portrait && !band ? 70 : 0, right: L.portrait && !band ? 70 : 0, textAlign: 'center', lineHeight: 1.45, textWrap: 'balance', ...band}}>
      <span style={{fontSize: size, fontFamily: L.font.sub, fontWeight: L.font.subWeight, letterSpacing: 1, boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone', ...look}}>
        {parts.map((x, i) => x.startsWith('[') ? <span key={i} style={{color: kw}}>{x.slice(1, -1)}</span> : x)}
      </span>
    </div>
  );
};

// ---------- 主体 ----------
// props: shots, subs, look（resolveStyle 的结果）, modules, talk, matte, source, avatar, subtitle, music, handoff, portraitLayout, measured, label
// 横屏还是竖屏看画布尺寸（config.js 的 orientation 决定）
export const Film = (props) => {
  const {look, modules: M, talk, matte, source, avatar, music, handoff, label, bgMedia, bgDim} = props;
  const f = useCurrentFrame();
  const {fps, durationInFrames, width, height} = useVideoConfig();
  const lay = layoutOf(width, height, props.portraitLayout);
  // 脸在哪、原片多大都是量出来的（measured.js），这里只按它排版
  const layout = resolveLayout({orientation: width >= height ? 'landscape' : 'portrait', portraitLayout: props.portraitLayout, source, avatar}, props.measured, look);
  // 不做图卡时，所有镜头都当全屏口播
  const shots = M.cards ? props.shots : props.shots.map((s) => ({...s, state: 'full', card: undefined}));
  const L = {...look, handoff, ...lay, layout, canvas: {width, height}, avatarCfg: avatar, avatarOn: M.avatar, subTop: subtitleTop(lay, height, props.subtitle, M.subtitles), drift: props.drift ?? 0.03,
    subFullTop: M.subtitles ? height - (lay.portrait ? props.subtitle.portrait : props.subtitle).bottom - (lay.portrait ? props.subtitle.portrait : props.subtitle).size * 3 : null};
  const w = useWeights(shots, handoff);
  const sfx = M.sfx ? buildSfx(fps, shots, look.sfx, M, (props.measured || {}).sfx) : [];
  // 横屏和竖屏「小头像」版式：人从全屏缩成小头像（同一个画面）。其他版式、或关掉了小头像时，用淡入淡出
  const morph = props.handoffStyle !== 'fade' && M.avatar && M.cards && (lay.kind === 'landscape' || lay.kind === 'pip') && !look.avatar.clip;
  const graphics = Math.max(w.pip, w.cutout);
  // 浮卡版式里人一直全屏；上图下人版式里人在下半屏
  const talkOpacity = lay.kind === 'float' ? Math.max(w.full, w.pip) : w.full;
  const stageOpacity = lay.kind === 'float' ? w.cutout : graphics;
  const sub = lay.portrait ? props.subtitle.portrait : props.subtitle;
  // 上图下人：讲图卡时字幕稳稳坐在分界线上方留白区，不压蓝线也不压下半屏人脸
  const subBottom = lay.kind === 'split' ? interpolate(w.pip, [0, 1], [sub.bottom, height - lay.band + 26]) : sub.bottom;
  const fz = lay.kind === 'float' ? floatZone(L) : null;
  const live = (s) => f >= s.from * fps - 1 && f < s.to * fps + 1;
  const behindShots = M.overlays && matte ? shots.filter((s) => s.state === 'full' && s.overlay && s.overlay.type === 'behind' && live(s)) : [];
  const fit = {width: '100%', height: '100%', objectFit: 'cover', objectPosition: layout.full.objectPosition};
  const fitBand = {...fit, objectPosition: layout.band ? layout.band.objectPosition : fit.objectPosition};
  const musicVol = (fr) => {
    const fade = Math.min(1, fr / fps, (durationInFrames - fr) / fps);
    return music.volume * fade * (music.duck + (1 - music.duck) * graphics);
  };
  return (
    <Ctx.Provider value={L}>
      <AbsoluteFill style={{background: look.p.bg}}>
        {!morph && <AbsoluteFill style={{opacity: talkOpacity}}><OffthreadVideo src={staticFile(talk)} style={fit} /></AbsoluteFill>}
        {/* 有抠像文件时的「背后大字」：压在原片之上、抠像人像之下，头完美挡住大字一截 */}
        {behindShots.map((s) => <BehindText key={`b${s.from}`} s={s} hasMatte />)}
        {behindShots.length > 0 && <AbsoluteFill style={{opacity: w.full}}><OffthreadVideo src={staticFile(matte)} transparent muted style={fit} /></AbsoluteFill>}
        <AbsoluteFill style={{opacity: stageOpacity}}><Stage talk={talk} bgMedia={bgMedia} bgDim={bgDim} /></AbsoluteFill>
        {lay.kind === 'split' && (
          <div style={{position: 'absolute', left: 0, right: 0, top: lay.band, bottom: 0, overflow: 'hidden', opacity: w.pip, borderTop: `6px solid ${look.p.accent}`}}>
            <OffthreadVideo src={staticFile(talk)} muted style={fitBand} />
          </div>
        )}
        {lay.kind === 'float' && fz && (
          <div style={{position: 'absolute', left: 40, right: 40, top: fz.top - 16, height: fz.height + 32, borderRadius: 34, opacity: w.pip,
            background: `${look.p.bg}F7`, boxShadow: '0 30px 80px rgba(0,0,0,.28)'}} />
        )}
        {/* 原位抠像：位置大小与原片完全一致 */}
        <AbsoluteFill style={{opacity: w.cutout}}>
          {matte ? <OffthreadVideo src={staticFile(matte)} transparent muted style={fit} /> : <OffthreadVideo src={staticFile(talk)} muted style={fit} />}
        </AbsoluteFill>
        {shots.filter((s) => s.card && CARDS[s.card.type] && live(s)).map((s) => { const C = CARDS[s.card.type]; return <C key={s.from} s={s} />; })}
        {morph && <Presenter m={w.pip / Math.max(1e-6, w.pip + w.full)} opacity={Math.min(1, w.pip + w.full)} talk={talk} avatar={avatar} />}
        {M.overlays && shots.filter((s) => s.overlay && live(s)).map((s) => <Overlay key={s.from} s={s} corner={avatar.corner} hasMatte={!!matte} />)}
        {!morph && M.avatar && (lay.kind === 'landscape' || lay.kind === 'pip') && <Avatar opacity={w.pip} talk={talk} avatar={avatar} />}
        {M.subtitles && <Subtitle subs={props.subs} size={sub.size} bottom={subBottom} />}
        {label && (
          <div style={{position: 'absolute', top: 34, left: '50%', transform: 'translateX(-50%)', padding: '10px 26px', borderRadius: 12, background: 'rgba(10,10,14,.82)',
            color: '#fff', fontFamily: '"Noto Sans SC"', fontWeight: 700, fontSize: 30, whiteSpace: 'nowrap'}}>{label}</div>
        )}
        {sfx.map((s, i) => (
          <Sequence key={i} from={s.at} durationInFrames={Math.round(fps * s.len)} layout="none">
            <Audio src={staticFile(`sfx/${s.src}`)} volume={(fr) => s.v * interpolate(fr, [fps * (s.len - 0.12), fps * s.len], [1, 0], CLAMP)} />
          </Sequence>
        ))}
        {M.music && <Audio src={staticFile(music.file)} volume={musicVol} />}
      </AbsoluteFill>
    </Ctx.Provider>
  );
};

// ---------- 零件对照表：把每套风格拆开并排摆，方便用户逐项挑 ----------
// rows：配色 / 字体 / 卡片 / 字幕 / 动效和音效；头像形状单独一行，四种形状和风格无关，任选
const Cell = ({children, bg, h}) => (
  <div style={{height: h, display: 'flex', alignItems: 'center', justifyContent: 'center', background: bg, borderRadius: 14, overflow: 'hidden', position: 'relative'}}>{children}</div>
);
const RowLabel = ({children, h}) => (
  <div style={{height: h, display: 'flex', alignItems: 'center', fontFamily: '"Noto Sans SC"', fontWeight: 900, fontSize: 30, color: '#14181F'}}>{children}</div>
);

export const Parts = ({looks, names, talk, crop, source, shapes, sample}) => {
  const {width} = useVideoConfig();
  const gap = 18, labelW = 170;
  const colW = (width - 60 - labelW - gap * looks.length) / looks.length;
  const H = {head: 70, palette: 110, font: 130, card: 190, sub: 110, motion: 90, avatar: 250};
  const col = (L, i, child, h) => (
    <Ctx.Provider key={i} value={{...L, handoff: 0.3}}>
      <div style={{width: colW}}>{child(L, h)}</div>
    </Ctx.Provider>
  );
  const row = (label, h, child) => (
    <div style={{display: 'flex', gap, marginBottom: gap}}>
      <div style={{width: labelW}}><RowLabel h={h}>{label}</RowLabel></div>
      {looks.map((L, i) => col(L, i, child, h))}
    </div>
  );
  const letters = 'ABCDEFGH';
  return (
    <AbsoluteFill style={{background: '#F4F5F8', padding: 30}}>
      {row('', H.head, (L, h) => {
        const i = looks.indexOf(L);
        return <RowLabel h={h}><span style={{fontSize: 40}}>{letters[i]}</span>&nbsp;·&nbsp;{names[i]}</RowLabel>;
      })}
      {row('配色', H.palette, (L, h) => (
        <Cell bg={L.p.bg} h={h}>
          {[L.p.accent, L.p.accent2, L.p.ink, L.p.keyword].map((c) => <div key={c} style={{width: 56, height: 56, borderRadius: 28, background: c, margin: '0 8px', border: '3px solid rgba(255,255,255,.7)'}} />)}
        </Cell>
      ))}
      {row('字体', H.font, (L, h) => (
        <Cell bg={L.p.bg} h={h}><div style={{textAlign: 'center'}}><Title size={58}>{sample.title}</Title><div style={{fontSize: 20, color: L.p.sub, fontFamily: '"Noto Sans SC"', marginTop: 6}}>{L.font.name}</div></div></Cell>
      ))}
      {row('卡片', H.card, (L, h) => (
        <Cell bg={L.p.bg} h={h}>
          <Box style={{padding: '20px 30px', transform: `rotate(${tiltOf(L)}deg)`}}>
            <Kicker>01</Kicker>
            <Title size={42} style={{marginTop: 8}}>{sample.item}</Title>
          </Box>
        </Cell>
      ))}
      {row('字幕', H.sub, (L, h) => {
        const look = L.subtitle === 'band' ? {...SUB_LOOKS.band, background: 'rgba(8,10,16,.86)', padding: '4px 18px'} : SUB_LOOKS[L.subtitle] || SUB_LOOKS.stroke;
        const parts = sample.sub.split(/(\[[^\]]+\])/);
        return (
          <Cell bg={L.p.bg} h={h}>
            <span style={{fontSize: Math.min(36, colW / 13), fontFamily: L.font.sub, fontWeight: L.font.subWeight, whiteSpace: 'nowrap', ...look}}>
              {parts.map((x, k) => x.startsWith('[') ? <span key={k} style={{color: L.p.keyword}}>{x.slice(1, -1)}</span> : x)}
            </span>
          </Cell>
        );
      })}
      {row('动效 · 音效', H.motion, (L, h) => (
        <Cell bg="#fff" h={h}><div style={{fontFamily: '"Noto Sans SC"', fontSize: 26, fontWeight: 700, color: '#14181F', textAlign: 'center', lineHeight: 1.5}}>{L.motion.name}<br /><span style={{color: '#5A6475', fontWeight: 500}}>音效：{L.sfx.name}</span></div></Cell>
      ))}
      <div style={{display: 'flex', gap, alignItems: 'center'}}>
        <div style={{width: labelW}}><RowLabel h={H.avatar}>头像形状</RowLabel></div>
        {shapes.map((A, i) => {
          const vh = A.h / crop.scale, vw = vh * (source ? source.width / source.height : 16 / 9);
          return (
            <div key={i} style={{width: colW, height: H.avatar, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#fff', borderRadius: 14}}>
              <div style={{width: A.w * 0.8, height: A.h * 0.8, borderRadius: A.radius, overflow: 'hidden', position: 'relative', border: '4px solid #fff', boxShadow: '0 8px 24px rgba(0,0,0,.18)'}}>
                <OffthreadVideo src={staticFile(talk)} startFrom={90} muted style={{position: 'absolute', width: vw * 0.8, height: vh * 0.8, left: (A.w / 2 - crop.x * vw) * 0.8, top: (A.h / 2 - crop.y * vh) * 0.8}} />
              </div>
              <div style={{fontFamily: '"Noto Sans SC"', fontSize: 24, fontWeight: 700, marginTop: 12, color: '#14181F'}}>{i + 1}. {A.name}</div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
