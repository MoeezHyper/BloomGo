// Live 2D bouquet drawing: flower heads in a dome, greenery, stems gathered by a
// ribbon bow, and the chosen wrapping (paper cone, glass vase or basket).
import { memo, ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Path, Pattern, Rect } from 'react-native-svg';
import { Fade } from '@/components/motion';
import { CARD_LOOK, Design, petal } from '@/lib/gifts';
import { motion } from '@/theme';

type Pal = { base: string; dark: string; light: string };
type Shape = 'rose' | 'tulip' | 'sunflower' | 'daisy' | 'gerbera' | 'cosmos' | 'orchid' | 'lily' | 'carnation' | 'pompon' | 'dahlia' | 'zinnia' | 'sweetpea' | 'anthurium' | 'spike' | 'tuberose';

const SHAPE: Record<string, Shape> = {
  rose: 'rose',
  tulip: 'tulip',
  sunflower: 'sunflower',
  daisy: 'daisy',
  gerbera: 'gerbera',
  cosmos: 'cosmos',
  orchid: 'orchid',
  lily: 'lily',
  carnation: 'carnation',
  chrysanthemum: 'pompon',
  dahlia: 'dahlia',
  zinnia: 'zinnia',
  'sweet-pea': 'sweetpea',
  anthurium: 'anthurium',
  gladiolus: 'spike',
  snapdragon: 'spike',
  tuberose: 'tuberose',
};
const SIZE: Record<Shape, number> = {
  rose: 1,
  tulip: 0.92,
  sunflower: 1.18,
  daisy: 0.86,
  gerbera: 1.04,
  cosmos: 0.95,
  orchid: 0.98,
  lily: 1.14,
  carnation: 0.95,
  pompon: 0.95,
  dahlia: 1.04,
  zinnia: 0.9,
  sweetpea: 0.84,
  anthurium: 1,
  spike: 0.72,
  tuberose: 0.7,
};
const TALL = new Set<Shape>(['spike', 'tuberose']);
const UPRIGHT = new Set<Shape>(['tulip', 'orchid', 'lily', 'anthurium', 'sweetpea', 'spike', 'tuberose']);

// ---------- Path helpers (unit coordinates, radius ~1) ----------
type Cmd = [string, ...number[]];
const r3 = (n: number) => Math.round(n * 100) / 100;

function pathOf(cmds: Cmd[], ox = 0, oy = 0, deg = 0, s = 1) {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const sn = Math.sin(a);
  let out = '';
  for (const [op, ...nums] of cmds) {
    out += op;
    for (let i = 0; i < nums.length; i += 2) {
      const x = nums[i]! * s;
      const y = nums[i + 1]! * s;
      out += ` ${r3(ox + x * c - y * sn)} ${r3(oy + x * sn + y * c)}`;
    }
    out += ' ';
  }
  return out;
}

function petalCmds(r0: number, r1: number, w: number, kind: 'round' | 'point' | 'notch'): Cmd[] {
  const k = r1 - r0;
  if (kind === 'point') {
    const mid = r0 + k * 0.5;
    return [['M', 0, -r0], ['Q', w * 1.3, -mid, 0, -r1], ['Q', -w * 1.3, -mid, 0, -r0], ['Z']];
  }
  if (kind === 'notch') {
    return [['M', 0, -r0], ['C', w, -r0 - k * 0.3, w, -r1, w * 0.38, -r1], ['L', 0, -r1 + k * 0.13], ['L', -w * 0.38, -r1], ['C', -w, -r1, -w, -r0 - k * 0.3, 0, -r0], ['Z']];
  }
  return [['M', 0, -r0], ['C', w, -r0 - k * 0.2, w * 0.95, -r1, 0, -r1], ['C', -w * 0.95, -r1, -w, -r0 - k * 0.2, 0, -r0], ['Z']];
}

const ring = (n: number, r0: number, r1: number, w: number, offset = 0, kind: 'round' | 'point' | 'notch' = 'round', ox = 0, oy = 0) =>
  Array.from({ length: n }, (_, i) => pathOf(petalCmds(r0, r1, w, kind), ox, oy, offset + (i * 360) / n)).join('');

function ruffle(n: number, r: number, amp: number, cx = 0, cy = 0) {
  let d = '';
  for (let i = 0; i <= n; i++) {
    const a = (i * 2 * Math.PI) / n;
    const p = `${r3(cx + r * Math.cos(a))} ${r3(cy + r * Math.sin(a))}`;
    if (i === 0) d += `M ${p}`;
    else {
      const m = ((i - 0.5) * 2 * Math.PI) / n;
      d += ` Q ${r3(cx + (r + amp) * Math.cos(m))} ${r3(cy + (r + amp) * Math.sin(m))} ${p}`;
    }
  }
  return `${d} Z`;
}

const dots = (pts: [number, number][], r: number) =>
  pts.map(([x, y]) => `M ${r3(x - r)} ${r3(y)} a ${r} ${r} 0 1 0 ${r3(2 * r)} 0 a ${r} ${r} 0 1 0 ${r3(-2 * r)} 0 `).join('');

const polar = (r: number, deg: number): [number, number] => [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180)];
const spokes = (n: number, r0: number, r1: number, offset = 0) =>
  Array.from({ length: n }, (_, i) => {
    const a = offset + (i * 360) / n;
    const [x0, y0] = polar(r0, a);
    const [x1, y1] = polar(r1, a);
    return `M ${r3(x0)} ${r3(y0)} L ${r3(x1)} ${r3(y1)} `;
  }).join('');

// ---------- Static unit shapes ----------
const U = {
  roseOuter: ring(5, 0.05, 1, 0.66),
  roseSpiral: 'M0.04 -0.04 C0.22 -0.1 0.28 0.14 0.08 0.24 C-0.16 0.36 -0.38 0.12 -0.3 -0.14 C-0.22 -0.4 0.2 -0.48 0.4 -0.22',
  roseCup: 'M-0.5 0.14 C-0.36 0.5 0.24 0.56 0.5 0.2',
  tulip: 'M-0.62 -0.35 C-0.72 0.3 -0.42 0.9 0 0.92 C0.42 0.9 0.72 0.3 0.62 -0.35 C0.45 -0.1 0.3 -0.05 0.2 -0.15 L0 -0.6 L-0.2 -0.15 C-0.3 -0.05 -0.45 -0.1 -0.62 -0.35 Z',
  tulipMid: 'M-0.3 -0.05 C-0.32 0.45 -0.15 0.8 0 0.85 C0.15 0.8 0.32 0.45 0.3 -0.05 L0 -0.62 Z',
  sunBack: ring(16, 0.3, 1, 0.18, 11.25, 'point'),
  sunFront: ring(16, 0.3, 0.96, 0.2),
  sunSeeds: dots(Array.from({ length: 10 }, (_, i) => polar(i % 2 ? 0.2 : 0.32, i * 36)), 0.035),
  daisy: ring(14, 0.18, 1, 0.16),
  gerberaOuter: ring(20, 0.24, 1, 0.13),
  gerberaInner: ring(20, 0.2, 0.62, 0.1, 9),
  cosmos: ring(8, 0.08, 1, 0.4, 0, 'notch'),
  cosmosVeins: spokes(8, 0.25, 0.75),
  orchidSepals: ring(3, 0.05, 0.95, 0.2, 0, 'point'),
  orchidPetals: ring(2, 0.02, 0.8, 0.55, 90),
  orchidLip: 'M-0.22 0.08 C-0.3 0.42 -0.1 0.64 0 0.64 C0.1 0.64 0.3 0.42 0.22 0.08 C0.12 0.18 -0.12 0.18 -0.22 0.08 Z',
  lilyBack: ring(3, 0.04, 1, 0.26, 60, 'point'),
  lilyFront: ring(3, 0.04, 1, 0.26, 0, 'point'),
  lilyRibs: spokes(6, 0.1, 0.7, -90),
  lilyStamens: spokes(6, 0.05, 0.55, -60),
  lilyAnthers: dots(Array.from({ length: 6 }, (_, i) => polar(0.57, -60 + i * 60)), 0.07),
  lilySpots: dots([polar(0.35, -80), polar(0.42, -100), polar(0.36, 40), polar(0.44, 20), polar(0.37, 160), polar(0.45, 140)], 0.03),
  carnation1: ruffle(18, 0.9, 0.12),
  carnation2: ruffle(13, 0.62, 0.1),
  carnation3: ruffle(9, 0.34, 0.08),
  pompon1: ring(24, 0.12, 1, 0.12),
  pompon2: ring(18, 0.08, 0.72, 0.12, 10),
  pompon3: ring(12, 0.04, 0.44, 0.12, 5),
  dahlia1: ring(16, 0.1, 1, 0.17, 0, 'point'),
  dahlia2: ring(12, 0.08, 0.72, 0.16, 15, 'point'),
  dahlia3: ring(8, 0.05, 0.45, 0.14, 0, 'point'),
  zinnia1: ring(14, 0.2, 1, 0.24),
  zinnia2: ring(11, 0.15, 0.68, 0.22, 16),
  zinniaFlorets: dots(Array.from({ length: 8 }, (_, i) => polar(0.2, i * 45)), 0.05),
  peaStandard: ruffle(11, 0.62, 0.09, 0, -0.18),
  anthurium: 'M0 0.9 C-0.9 0.3 -1 -0.6 -0.45 -0.8 C-0.2 -0.88 0 -0.65 0 -0.55 C0 -0.65 0.2 -0.88 0.45 -0.8 C1 -0.6 0.9 0.3 0 0.9 Z',
  anthuriumShine: 'M-0.55 -0.55 C-0.75 -0.3 -0.7 0 -0.5 0.2 C-0.6 -0.05 -0.6 -0.3 -0.4 -0.5 Z',
  anthuriumVeins: 'M0 0.75 C-0.05 0.2 -0.1 -0.2 -0.05 -0.5 M0 0.6 C-0.4 0.3 -0.55 -0.1 -0.5 -0.45 M0 0.6 C0.4 0.3 0.55 -0.1 0.5 -0.45',
  spikeFlorets: [0, 1, 2, 3, 4].map((k) => ruffle(9, 0.6 - k * 0.08, 0.07, k % 2 ? 0.1 : -0.1, 0.45 - k * 0.42)).reverse(),
  spikeCentres: dots([0, 1, 2, 3, 4].map((k) => [k % 2 ? 0.1 : -0.1, 0.45 - k * 0.42] as [number, number]), 0.1),
};
const TUBEROSE_STARS = [0, 1, 2, 3, 4].map((k) => ring(6, 0, 0.5 - k * 0.06, (0.5 - k * 0.06) * 0.3, 0, 'point', k % 2 ? 0.12 : -0.12, 0.45 - k * 0.4)).reverse();
const LEAF: Cmd[] = [['M', 0, 0], ['C', 0.38, -0.25, 0.34, -0.75, 0, -1], ['C', -0.34, -0.75, -0.38, -0.25, 0, 0], ['Z']];
const STEM = '#557F4A';

function Head({ shape, c, color }: { shape: Shape; c: Pal; color: string }) {
  const sw = 0.035;
  switch (shape) {
    case 'rose':
      return (
        <>
          <Circle r={0.98} fill={c.dark} />
          <Path d={U.roseOuter} fill={c.base} stroke={c.dark} strokeWidth={sw} />
          <Circle r={0.55} fill={c.base} />
          <Path d={U.roseSpiral} stroke={c.dark} strokeWidth={0.09} fill="none" strokeLinecap="round" />
          <Path d={U.roseCup} stroke={c.dark} strokeWidth={0.07} fill="none" strokeLinecap="round" opacity={0.7} />
          <Circle cx={-0.15} cy={-0.2} r={0.13} fill={c.light} opacity={0.55} />
        </>
      );
    case 'tulip':
      return (
        <>
          <Path d={U.tulip} fill={c.base} stroke={c.dark} strokeWidth={sw} />
          <Path d={U.tulipMid} fill={c.light} opacity={0.5} />
          <Path d="M0 -0.3 L0 0.72" stroke={c.dark} strokeWidth={0.04} opacity={0.35} />
        </>
      );
    case 'sunflower':
      return (
        <>
          <Path d={U.sunBack} fill={c.dark} />
          <Path d={U.sunFront} fill={c.base} stroke={c.dark} strokeWidth={0.025} />
          <Circle r={0.4} fill="#5A3A1E" />
          <Circle r={0.27} fill="#3B2513" />
          <Path d={U.sunSeeds} fill="#8A5E34" />
        </>
      );
    case 'daisy':
      return (
        <>
          <Path d={U.daisy} fill={c.base} stroke={c.dark} strokeWidth={0.03} />
          <Circle r={0.26} fill="#EDB83A" stroke="#C9951A" strokeWidth={0.04} />
        </>
      );
    case 'gerbera':
      return (
        <>
          <Path d={U.gerberaOuter} fill={c.base} stroke={c.dark} strokeWidth={0.025} />
          <Path d={U.gerberaInner} fill={c.light} opacity={0.85} />
          <Circle r={0.25} fill="#D9A62E" />
          <Circle r={0.16} fill="#3F3A22" />
        </>
      );
    case 'cosmos':
      return (
        <>
          <Path d={U.cosmos} fill={c.base} stroke={c.dark} strokeWidth={0.03} />
          <Path d={U.cosmosVeins} stroke={c.dark} strokeWidth={0.025} opacity={0.4} />
          <Circle r={0.2} fill="#E9B23A" stroke="#C48E1C" strokeWidth={0.03} />
        </>
      );
    case 'orchid': {
      const lip = color === 'white' ? '#D9798F' : c.dark;
      return (
        <>
          <Path d={U.orchidSepals} fill={c.light} stroke={c.dark} strokeWidth={0.03} />
          <Path d={U.orchidPetals} fill={c.base} stroke={c.dark} strokeWidth={0.03} />
          <Path d={U.orchidLip} fill={lip} />
          <Circle cy={-0.02} r={0.1} fill="#FFF8E6" stroke={c.dark} strokeWidth={0.02} />
        </>
      );
    }
    case 'lily':
      return (
        <>
          <Path d={U.lilyBack} fill={c.light} stroke={c.dark} strokeWidth={sw} />
          <Path d={U.lilyFront} fill={c.base} stroke={c.dark} strokeWidth={sw} />
          <Path d={U.lilyRibs} stroke={color === 'white' ? '#D2DFAE' : c.light} strokeWidth={0.05} strokeLinecap="round" />
          {color !== 'white' && <Path d={U.lilySpots} fill={c.dark} />}
          <Path d={U.lilyStamens} stroke="#7DA05A" strokeWidth={0.035} />
          <Path d={U.lilyAnthers} fill="#9A4A22" />
        </>
      );
    case 'carnation':
      return (
        <>
          <Path d={U.carnation1} fill={c.base} stroke={c.dark} strokeWidth={0.04} />
          <Path d={U.carnation2} fill={c.base} stroke={c.dark} strokeWidth={0.04} />
          <Path d={U.carnation3} fill={c.light} stroke={c.dark} strokeWidth={0.04} />
        </>
      );
    case 'pompon':
      return (
        <>
          <Path d={U.pompon1} fill={c.base} stroke={c.dark} strokeWidth={0.02} />
          <Path d={U.pompon2} fill={c.base} stroke={c.dark} strokeWidth={0.02} />
          <Path d={U.pompon3} fill={c.light} stroke={c.dark} strokeWidth={0.02} />
          <Circle r={0.1} fill={c.dark} />
        </>
      );
    case 'dahlia':
      return (
        <>
          <Path d={U.dahlia1} fill={c.base} stroke={c.dark} strokeWidth={0.03} />
          <Path d={U.dahlia2} fill={c.base} stroke={c.dark} strokeWidth={0.03} />
          <Path d={U.dahlia3} fill={c.light} stroke={c.dark} strokeWidth={0.03} />
          <Circle r={0.09} fill="#E3B23C" />
        </>
      );
    case 'zinnia':
      return (
        <>
          <Path d={U.zinnia1} fill={c.base} stroke={c.dark} strokeWidth={0.03} />
          <Path d={U.zinnia2} fill={c.dark} opacity={0.55} />
          <Circle r={0.24} fill="#7A4A22" />
          <Path d={U.zinniaFlorets} fill="#F2C230" />
        </>
      );
    case 'sweetpea':
      return (
        <>
          <Path d={U.peaStandard} fill={c.base} stroke={c.dark} strokeWidth={0.04} />
          <Ellipse cx={-0.36} cy={0.3} rx={0.34} ry={0.27} fill={c.light} stroke={c.dark} strokeWidth={0.035} />
          <Ellipse cx={0.36} cy={0.3} rx={0.34} ry={0.27} fill={c.light} stroke={c.dark} strokeWidth={0.035} />
          <Ellipse cy={0.42} rx={0.15} ry={0.2} fill={c.base} stroke={c.dark} strokeWidth={0.03} />
        </>
      );
    case 'anthurium':
      return (
        <>
          <Path d={U.anthurium} fill={c.base} stroke={c.dark} strokeWidth={sw} />
          <Path d={U.anthuriumVeins} stroke={c.dark} strokeWidth={0.03} fill="none" opacity={0.35} />
          <Path d={U.anthuriumShine} fill={c.light} opacity={0.55} />
          <Path d="M0 -0.25 Q0.12 0.05 0.34 0.02" stroke="#F1E2A8" strokeWidth={0.13} strokeLinecap="round" fill="none" />
        </>
      );
    case 'spike':
      return (
        <>
          <Path d="M0 0.9 L0 -1.9" stroke={STEM} strokeWidth={0.1} />
          <Ellipse cy={-1.72} rx={0.1} ry={0.24} fill="#9DBB7E" />
          <Ellipse cx={0.06} cy={-1.4} rx={0.14} ry={0.26} fill={c.light} stroke={c.dark} strokeWidth={0.03} />
          {U.spikeFlorets.map((d, i) => (
            <Path key={i} d={d} fill={c.base} stroke={c.dark} strokeWidth={0.04} />
          ))}
          <Path d={U.spikeCentres} fill={c.dark} opacity={0.6} />
        </>
      );
    case 'tuberose':
      return (
        <>
          <Path d="M0 0.9 L0 -1.8" stroke={STEM} strokeWidth={0.1} />
          <Ellipse cy={-1.62} rx={0.09} ry={0.2} fill="#CFDDB0" />
          <Ellipse cx={-0.12} cy={-1.3} rx={0.1} ry={0.22} fill="#EEF0DC" />
          {TUBEROSE_STARS.map((d, i) => (
            <Path key={i} d={d} fill={c.base} stroke="#D8D2BE" strokeWidth={0.03} />
          ))}
        </>
      );
  }
}

// ---------- Layout ----------
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => clamp(Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt), 0, 255);
  const r = f((n >> 16) & 255);
  const g = f((n >> 8) & 255);
  const b = f(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

const PAPER: Record<string, { back: string; back2: string; front: string; front2: string; line: string }> = {
  kraft: { back: '#B88C5E', back2: '#D6B58B', front: '#CFA676', front2: '#C29767', line: '#8F6B43' },
  pastel: { back: '#E7BDB7', back2: '#F6E4DD', front: '#F1D2CB', front2: '#F8E8E1', line: '#C9958C' },
  'luxe-black': { back: '#1B1E22', back2: '#2C3036', front: '#24282D', front2: '#30353B', line: '#C9A04F' },
  'jute-lace': { back: '#A8834F', back2: '#C9A675', front: '#B8925E', front2: '#AD8753', line: '#80613A' },
};
const RIBBON_HEX: Record<string, string> = { ivory: '#F1E8D8', blush: '#E8B4AC', red: '#B3303B', sage: '#94AF92', gold: '#C9A04F', black: '#25282C' };

function Bow({ x, y, hex, band = 34, scale = 1 }: { x: number; y: number; hex: string; band?: number; scale?: number }) {
  const dark = shade(hex, -0.22);
  return (
    <G transform={`translate(${x} ${y}) scale(${scale})`}>
      <Rect x={-band / 2} y={-5} width={band} height={10} rx={3} fill={hex} stroke={dark} strokeWidth={0.7} />
      <Path d="M-2 3 C-6 14 -10 26 -16 38 L-9 35 L-5 42 C-1 28 1 14 2 3 Z" fill={hex} stroke={dark} strokeWidth={0.7} />
      <Path d="M2 3 C7 13 12 24 19 34 L12 33 L10 41 C6 28 3 14 -1 3 Z" fill={shade(hex, -0.08)} stroke={dark} strokeWidth={0.7} />
      <Path d="M0 0 C-10 -20 -34 -16 -28 -1 C-24 9 -9 6 0 0 Z" fill={hex} stroke={dark} strokeWidth={0.8} />
      <Path d="M0 0 C10 -20 34 -16 28 -1 C24 9 9 6 0 0 Z" fill={hex} stroke={dark} strokeWidth={0.8} />
      <Path d="M-4 -1 C-11 -12 -24 -11 -22 -3 C-18 2 -9 2 -4 -1 Z" fill={dark} opacity={0.3} />
      <Path d="M4 -1 C11 -12 24 -11 22 -3 C18 2 9 2 4 -1 Z" fill={dark} opacity={0.3} />
      <Ellipse rx={6} ry={6.5} fill={hex} stroke={dark} strokeWidth={0.8} />
    </G>
  );
}

function BouquetPreviewImpl({
  design,
  width = 300,
  card,
  lite,
  style,
}: {
  design: Design;
  width?: number;
  card?: string | null;
  lite?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const key = drawingKey(design, card, lite);

  const art = useMemo(() => {
    const cx = 150;
    const S = design.size === 'petite' ? 0.82 : design.size === 'grand' ? 1.12 : 1;
    const wrap = design.wrapping;
    const isPaper = !!PAPER[wrap];
    const ribbon = RIBBON_HEX[design.ribbon] ?? '#F1E8D8';
    // Fixed seeds so the drawing stays put while counts and colours change.
    const rand = rng(7);
    const jitter = rng(31);

    // Visible heads: proportional to stems, capped so big bouquets stay light to draw.
    const total = design.lines.reduce((n, l) => n + l.count, 0) || 1;
    const cap = lite ? 12 : 26;
    const k = Math.min(1, cap / total);
    const units: { shape: Shape; c: Pal; color: string; h: number }[] = [];
    design.lines.forEach((l) => {
      const v = Math.max(1, Math.round(l.count * k));
      const shape = SHAPE[l.flower] ?? 'daisy';
      for (let j = 0; j < v; j++) units.push({ shape, c: petal(l.color), color: l.color, h: hash(`${l.flower}${l.color}${j}`) });
    });
    const n = units.length;
    const fill = clamp(Math.sqrt(n / 14), 0.68, 1);
    const rx = 88 * S * fill;
    const ry = 64 * S * fill;
    // Smaller domes sit lower so stems stay short.
    const cy = wrap === 'basket' ? 160 : wrap === 'vase' ? Math.max(122, 214 - ry - 26) : 122 + (1 - fill * S) * 26;

    // Golden-angle spiral inside the dome; tall spikes take the top spots.
    const pos = Array.from({ length: n }, (_, i) => {
      const t = Math.sqrt((i + 0.5) / n);
      const th = i * 2.39996;
      return { x: cx + t * rx * 0.94 * Math.cos(th) + (jitter() - 0.5) * 6, y: cy + t * ry * 0.9 * Math.sin(th) + (jitter() - 0.5) * 6 };
    }).sort((a, b) => a.y - b.y);
    const ordered = [...units.filter((u) => TALL.has(u.shape)), ...units.filter((u) => !TALL.has(u.shape)).sort((a, b) => a.h - b.h)];
    const base = clamp(0.6 * Math.sqrt((Math.PI * rx * ry) / n), 12, 30);
    const heads = ordered
      .map((u, i) => {
        const p = pos[i]!;
        const lean = ((p.x - cx) / Math.max(rx, 1)) * (TALL.has(u.shape) ? 16 : 22);
        const rot = UPRIGHT.has(u.shape) ? lean + ((u.h % 100) / 100 - 0.5) * 14 : u.h % 360;
        return { ...u, x: p.x, y: p.y, r: base * SIZE[u.shape], rot };
      })
      .sort((a, b) => (TALL.has(a.shape) === TALL.has(b.shape) ? a.y - b.y : TALL.has(a.shape) ? -1 : 1));

    const waist = wrap === 'vase' ? 214 : wrap === 'basket' ? 236 : 238;
    const bottom = 314;
    const out: ReactNode[] = [];
    const push = (node: ReactNode) => out.push(node);
    let id = 0;
    const kid = () => `e${id++}`;

    // Ground shadow
    push(<Ellipse key={kid()} cx={cx} cy={wrap === 'basket' ? 306 : bottom + 10} rx={wrap === 'basket' ? 92 * S : 52} ry={6} fill="#1F3D2B" opacity={0.08} />);

    // Back paper sheets fanned behind the flowers.
    if (isPaper) {
      const p = PAPER[wrap]!;
      const W = rx + 18 * S;
      const top = cy - ry - 16;
      const sheet = `M ${cx - 14} ${waist} L ${cx - W} ${top + 30} C ${cx - W * 0.55} ${top - 8} ${cx + W * 0.55} ${top - 8} ${cx + W} ${top + 30} L ${cx + 14} ${waist} Z`;
      push(<Path key={kid()} d={sheet} fill={wrap === 'jute-lace' ? `url(#jute${uid})` : p.back} transform={`rotate(-9 ${cx} ${waist})`} />);
      push(<Path key={kid()} d={sheet} fill={p.back2} transform={`rotate(9 ${cx} ${waist})`} />);
    }
    if (wrap === 'basket') {
      const Wb = 88 * S + 6;
      const handle = `M ${cx - Wb + 12} ${waist} C ${cx - Wb + 4} ${cy - ry - 120 * S} ${cx + Wb - 4} ${cy - ry - 120 * S} ${cx + Wb - 12} ${waist}`;
      push(<Path key={kid()} d={handle} stroke="#946B3C" strokeWidth={8} fill="none" strokeLinecap="round" />);
      push(<Path key={kid()} d={handle} stroke="#C49A62" strokeWidth={3} fill="none" strokeDasharray="6 5" />);
    }

    // Foliage ring around the dome.
    const leafA: string[] = [];
    const leafB: string[] = [];
    const ribs: string[] = [];
    const L = 13;
    for (let i = 0; i < L; i++) {
      const a = 150 + (240 / (L - 1)) * i + (rand() - 0.5) * 8;
      const [px, py] = polar(1, a);
      const bx = cx + px * rx * 0.86;
      const by = cy + py * ry * 0.86;
      const len = (22 + rand() * 8) * S;
      (i % 2 ? leafA : leafB).push(pathOf(LEAF, bx, by, a + 90, len));
      ribs.push(pathOf([['M', 0, 0], ['L', 0, -0.8]], bx, by, a + 90, len));
    }
    push(<Path key={kid()} d={leafB.join('')} fill="#3F6845" />);
    push(<Path key={kid()} d={leafA.join('')} fill="#527F55" />);
    push(<Path key={kid()} d={ribs.join('')} stroke="#7FA37A" strokeWidth={0.8} opacity={0.7} />);

    if (design.greenery.includes('fern')) {
      const fronds: string[] = [];
      const rach: string[] = [];
      for (const a of [188, 226, 314, 352]) {
        const [px, py] = polar(1, a);
        const len = 58 * S;
        const ox = cx + px * rx * 0.7;
        const oy = cy + py * ry * 0.7;
        rach.push(pathOf([['M', 0, 0], ['L', 0, -1]], ox, oy, a + 90, len));
        for (let j = 1; j <= 9; j++) {
          const t = j / 10;
          const ll = (1 - t) * 0.3 + 0.08;
          for (const side of [-1, 1]) fronds.push(pathOf(petalCmds(0, ll, ll * 0.28, 'point'), ox + px * len * t, oy + py * len * t, a + 90 + side * 55, len));
        }
      }
      push(<Path key={kid()} d={fronds.join('')} fill="#3E7A47" />);
      push(<Path key={kid()} d={rach.join('')} stroke="#2F6338" strokeWidth={1.2} />);
    }
    if (design.greenery.includes('eucalyptus')) {
      const leaves: [number, number][] = [];
      const twigs: string[] = [];
      for (const a of [200, 240, 300, 340, ...(S > 1 ? [270] : [])]) {
        const [px, py] = polar(1, a);
        const ox = cx + px * rx * 0.75;
        const oy = cy + py * ry * 0.75;
        const len = 42 * S;
        twigs.push(pathOf([['M', 0, 0], ['L', 0, -1]], ox, oy, a + 90, len));
        for (let j = 1; j <= 4; j++) {
          const t = j / 4.4;
          const [nx, ny] = polar(6.5, a + 90);
          const sx = ox + px * len * t;
          const sy = oy + py * len * t;
          leaves.push([sx + nx, sy + ny], [sx - nx, sy - ny]);
        }
      }
      push(<Path key={kid()} d={twigs.join('')} stroke="#7F998B" strokeWidth={1.3} />);
      push(<Path key={kid()} d={dots(leaves, 5.4 * S)} fill="#A3B9AB" stroke="#7F998B" strokeWidth={0.8} />);
    }
    if (design.greenery.includes('babys-breath') && !lite) {
      const pts: [number, number][] = [];
      for (let i = 0; i < 14; i++) {
        const a = 160 + (220 / 13) * i;
        const [px, py] = polar(1, a);
        const ccx = cx + px * rx * (0.95 + rand() * 0.15);
        const ccy = cy + py * ry * (0.95 + rand() * 0.15);
        for (let j = 0; j < 7; j++) pts.push([ccx + (rand() - 0.5) * 16, ccy + (rand() - 0.5) * 14]);
      }
      for (let i = 0; i < 40; i++) {
        const [px, py] = polar(Math.sqrt(rand()), rand() * 360);
        pts.push([cx + px * rx * 0.85, cy + py * ry * 0.8]);
      }
      push(<Path key={kid()} d={dots(pts, 2.1)} fill="#FFFFFF" stroke="#DCD5C6" strokeWidth={0.5} />);
    }

    // Stems gathered at the tie point.
    const tieY = wrap === 'basket' ? waist + 20 : waist;
    let stems = '';
    for (const h of heads) {
      const tx = cx + (h.x - cx) * 0.06;
      stems += `M ${r3(h.x)} ${r3(h.y)} L ${r3(tx)} ${tieY} `;
      if (wrap === 'vase') stems += `L ${r3(cx + (h.x - cx) * 0.28)} ${bottom - 10} `;
    }
    push(<Path key={kid()} d={stems} stroke={STEM} strokeWidth={2.2} fill="none" strokeLinecap="round" />);

    // Flower heads, back to front.
    for (const h of heads) {
      push(
        <G key={kid()} transform={`translate(${r3(h.x)} ${r3(h.y)}) rotate(${r3(h.rot)}) scale(${r3(h.r)})`}>
          <Head shape={h.shape} c={h.c} color={h.color} />
        </G>
      );
    }

    if (design.greenery.includes('jasmine')) {
      const buds: string[] = [];
      const threads: string[] = [];
      for (const [dy, sag] of [[0.02, 0.62], [0.3, 0.88]] as const) {
        const x0 = cx - rx * 0.92;
        const x1 = cx + rx * 0.92;
        const y0 = cy + ry * dy;
        const ccy = cy + ry * sag;
        threads.push(`M ${r3(x0)} ${r3(y0)} Q ${cx} ${r3(ccy)} ${r3(x1)} ${r3(y0)} `);
        const steps = lite ? 10 : 18;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const x = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x1;
          const y = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * ccy + t * t * y0;
          const ang = (Math.atan2(2 * (1 - t) * (ccy - y0) + 2 * t * (y0 - ccy), 2 * (1 - t) * (cx - x0) + 2 * t * (x1 - cx)) * 180) / Math.PI;
          buds.push(pathOf(petalCmds(-0.5, 0.5, 0.34, 'round'), x, y, ang + 90 + (i % 2 ? 30 : -30), 8.5));
        }
      }
      push(<Path key={kid()} d={threads.join('')} stroke="#E7E1CC" strokeWidth={0.9} fill="none" />);
      push(<Path key={kid()} d={buds.join('')} fill="#FFFDF6" stroke="#D3CCB5" strokeWidth={0.5} />);
    }

    if (card) {
      const look = CARD_LOOK[card] ?? CARD_LOOK.classic!;
      push(
        <G key={kid()} transform={`translate(${r3(cx + rx * 0.62)} ${r3(cy + ry * 0.05)}) rotate(12)`}>
          <Path d="M -2 10 L -6 58" stroke="#7B6A4A" strokeWidth={1.4} />
          <Rect x={-17} y={-12} width={34} height={24} rx={2.5} fill={look.bg} stroke={look.edge} strokeWidth={1} />
          <Path d="M -10 -3 H 10 M -10 3 H 5" stroke={look.accent} strokeWidth={1.2} opacity={0.75} strokeLinecap="round" />
        </G>
      );
    }

    // Front wrapping and the bow.
    if (isPaper) {
      const p = PAPER[wrap]!;
      const Wf = Math.max(rx * 0.98, 52 * S);
      const yTop = cy + ry * 0.5;
      const edge = `M ${r3(cx - Wf)} ${r3(yTop)} Q ${cx} ${r3(yTop + 38)} ${r3(cx + Wf)} ${r3(yTop)}`;
      const paperFill = wrap === 'jute-lace' ? `url(#jute${uid})` : p.front;
      if (wrap === 'jute-lace') {
        const pts: [number, number][] = [];
        for (let i = 0; i <= 16; i++) {
          const t = i / 16;
          const x = (1 - t) ** 2 * (cx - Wf) + 2 * (1 - t) * t * cx + t * t * (cx + Wf);
          const y = (1 - t) ** 2 * yTop + 2 * (1 - t) * t * (yTop + 38) + t * t * yTop;
          pts.push([x, y]);
        }
        push(<Path key={kid()} d={dots(pts, 5.5)} fill="#FBF8F1" stroke="#E0D6C2" strokeWidth={0.6} />);
        push(<Path key={kid()} d={dots(pts.map(([x, y]) => [x, y - 2.2]), 1.3)} fill="#E0D6C2" />);
      }
      push(<Path key={kid()} d={`${edge} L ${cx + 15} ${waist} L ${cx - 15} ${waist} Z`} fill={paperFill} />);
      push(
        <Path
          key={kid()}
          d={`M ${r3(cx - Wf)} ${r3(yTop)} Q ${r3(cx - Wf * 0.2)} ${r3(yTop + 30)} ${r3(cx + Wf * 0.55)} ${r3(yTop + 19)} L ${cx + 6} ${waist} L ${cx - 15} ${waist} Z`}
          fill={wrap === 'jute-lace' ? `url(#jute${uid})` : p.front2}
          stroke={p.line}
          strokeWidth={0.6}
          strokeOpacity={0.5}
        />
      );
      push(<Path key={kid()} d={`M ${r3(cx - Wf * 0.45)} ${r3(yTop + 24)} L ${cx - 6} ${waist}`} stroke={p.line} strokeWidth={1} opacity={0.35} />);
      push(<Path key={kid()} d={`M ${cx - 15} ${waist} L ${cx + 15} ${waist} L ${cx + 36} ${bottom} Q ${cx} ${bottom + 8} ${cx - 36} ${bottom} Z`} fill={paperFill} />);
      push(<Path key={kid()} d={`M ${cx - 15} ${waist} L ${cx + 2} ${waist} L ${cx - 4} ${bottom + 5} Q ${cx - 20} ${bottom + 3} ${cx - 36} ${bottom} Z`} fill={wrap === 'jute-lace' ? `url(#jute${uid})` : p.front2} stroke={p.line} strokeWidth={0.6} strokeOpacity={0.4} />);
      if (wrap === 'luxe-black') push(<Path key={kid()} d={edge} stroke="#C9A04F" strokeWidth={1.6} fill="none" />);
      push(<Bow key={kid()} x={cx} y={waist} hex={ribbon} />);
    } else if (wrap === 'vase') {
      const N = waist;
      const vase = `M ${cx - 28} ${N} C ${cx - 30} ${N + 18} ${cx - 50} ${N + 34} ${cx - 50} ${N + 58} C ${cx - 50} ${N + 80} ${cx - 38} ${bottom} ${cx - 26} ${bottom} L ${cx + 26} ${bottom} C ${cx + 38} ${bottom} ${cx + 50} ${N + 80} ${cx + 50} ${N + 58} C ${cx + 50} ${N + 34} ${cx + 30} ${N + 18} ${cx + 28} ${N} Z`;
      push(
        <G key={kid()}>
          <Defs>
            <ClipPath id={`vase${uid}`}>
              <Path d={vase} />
            </ClipPath>
          </Defs>
          <Path d={vase} fill="#D4E6EC" opacity={0.42} />
          <Rect x={0} y={N + 42} width={300} height={100} fill="#9CC6D4" opacity={0.3} clipPath={`url(#vase${uid})`} />
          <Path d={`M ${cx - 47} ${N + 42} L ${cx + 47} ${N + 42}`} stroke="#FFFFFF" strokeWidth={1} opacity={0.7} />
          <Path d={vase} fill="none" stroke="#7F9CA8" strokeWidth={1.4} opacity={0.75} />
          <Ellipse cx={cx} cy={N} rx={28} ry={3.5} fill="none" stroke="#7F9CA8" strokeWidth={1.2} opacity={0.8} />
          <Path d={`M ${cx - 40} ${N + 40} C ${cx - 44} ${N + 60} ${cx - 40} ${N + 78} ${cx - 31} ${bottom - 8}`} stroke="#FFFFFF" strokeWidth={3} opacity={0.65} strokeLinecap="round" fill="none" />
        </G>
      );
      push(<Bow key={kid()} x={cx} y={N + 9} hex={ribbon} band={60} scale={0.9} />);
    } else if (wrap === 'basket') {
      const Wb = 88 * S + 6;
      const rim = waist;
      const b = 298;
      push(<Path key={kid()} d={`M ${cx - Wb} ${rim} L ${cx + Wb} ${rim} L ${cx + Wb * 0.8} ${b} Q ${cx} ${b + 8} ${cx - Wb * 0.8} ${b} Z`} fill={`url(#weave${uid})`} stroke="#80592F" strokeWidth={1} />);
      push(<Rect key={kid()} x={cx - Wb - 5} y={rim - 6} width={2 * Wb + 10} height={12} rx={6} fill="#A9793F" stroke="#80592F" strokeWidth={1} />);
      push(<Path key={kid()} d={`M ${cx - Wb} ${rim} L ${cx + Wb} ${rim}`} stroke="#D2AA70" strokeWidth={2} strokeDasharray="5 4" />);
      push(<Bow key={kid()} x={cx - Wb * 0.55} y={rim} hex={ribbon} band={0} scale={0.85} />);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, uid]);

  return (
    <View style={[{ width, height: width * 1.1 }, style]}>
      <Svg width={width} height={width * 1.1} viewBox="0 0 300 330">
        <Defs>
          <Pattern id={`jute${uid}`} patternUnits="userSpaceOnUse" width={6} height={6}>
            <Rect width={6} height={6} fill="#B8925E" />
            <Path d="M0 3 H6 M3 0 V6" stroke="#8C6A3E" strokeWidth={0.9} opacity={0.45} />
          </Pattern>
          <Pattern id={`weave${uid}`} patternUnits="userSpaceOnUse" width={16} height={10}>
            <Rect width={16} height={10} fill="#BC8D55" />
            <Path d="M0 5 H16" stroke="#8E6536" strokeWidth={1.2} />
            <Path d="M4 0 V5 M12 5 V10" stroke="#8E6536" strokeWidth={1} />
          </Pattern>
        </Defs>
        {art}
      </Svg>
    </View>
  );
}

export const BouquetPreview = memo(BouquetPreviewImpl);

// Everything that changes the drawing (the design's name doesn't).
const drawingKey = (design: Design, card?: string | null, lite?: boolean) =>
  JSON.stringify([design.lines, design.greenery, design.wrapping, design.ribbon, design.size, card ?? null, !!lite]);

type Layer = { sig: string; design: Design; card?: string | null };

// Builder preview: each change cross-fades in over the previous drawing (new flowers, colours,
// wrapping and ribbon blend in instead of snapping). The previous layer stays mounted under the
// new one until the fade ends, keyed so neither drawing is recomputed.
export function LiveBouquetPreview({ design, width, card, style }: { design: Design; width: number; card?: string | null; style?: StyleProp<ViewStyle> }) {
  const sig = drawingKey(design, card);
  const [layers, setLayers] = useState<{ top: Layer; under: Layer | null }>({ top: { sig, design, card }, under: null });
  // Derived state: swap layers in the same render the design changes (no blank frame).
  // While a fade is still running, keep the opaque layer underneath instead of promoting the
  // half-faded top (which would leave two translucent layers and dim the bouquet).
  // (If the change goes back to the drawing underneath, that layer is already opaque and simply
  // moves to the top, keeping its key.)
  const under = layers.under && layers.under.sig !== sig ? layers.under : layers.top;
  if (layers.top.sig !== sig) setLayers({ top: { sig, design, card }, under });
  const animate = useRef(false);
  useEffect(() => {
    animate.current = true;
  }, []);
  // Drop the under layer only once the latest top has had time to become fully opaque.
  const topSig = layers.top.sig;
  useEffect(() => {
    const t = setTimeout(() => setLayers((l) => (l.top.sig === topSig && l.under ? { ...l, under: null } : l)), motion.base + 60);
    return () => clearTimeout(t);
  }, [topSig]);

  const list = layers.top.sig === sig ? [layers.under, { sig, design, card }] : [under, { sig, design, card }];
  return (
    <View style={[{ width, height: width * 1.1 }, style]}>
      {list.map((l) =>
        l ? (
          <Fade key={l.sig} duration={motion.base} skip={!animate.current} style={StyleSheet.absoluteFill}>
            <BouquetPreview design={l.design} width={width} card={l.card} />
          </Fade>
        ) : null
      )}
    </View>
  );
}
