import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg';
import { colors } from '@/theme';

// The app's mark: a garden arch with a blooming sprout. Same geometry as assets/icon.png
// and assets/splash-icon.png (1024 box), so the startup screen lines up with the native splash.
const PETALS = Array.from({ length: 5 }, (_, i) => {
  const deg = -90 + i * 72;
  const a = (deg * Math.PI) / 180;
  return { x: 512 + Math.cos(a) * 44, y: 476 + Math.sin(a) * 44, rot: deg + 90 };
});

type Props = {
  size: number;
  // Scale of the drawing inside its box (the splash image uses 1.2, the icon 1).
  scale?: number;
  color?: string;
  bloom?: string;
  center?: string;
};

export function BrandMark({ size, scale = 1, color = colors.bg, bloom = colors.blushDeep, center = colors.gold }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024">
      <G transform={`translate(512 512) scale(${scale}) translate(-512 -534)`}>
        <Path d="M332 772 V478 A180 180 0 0 1 692 478 V772" fill="none" stroke={color} strokeWidth={40} strokeLinecap="round" />
        <Path d="M286 772 H738" stroke={color} strokeWidth={40} strokeLinecap="round" />
        <Path d="M512 772 V548" stroke={color} strokeWidth={30} strokeLinecap="round" />
        <Path d="M512 690 C462 694 418 664 404 612 C458 606 502 636 512 690 Z" fill={color} />
        <Path d="M512 636 C562 640 606 610 620 558 C566 552 522 582 512 636 Z" fill={color} />
        {PETALS.map((p, i) => (
          <Ellipse key={i} cx={p.x} cy={p.y} rx={31.2} ry={40} transform={`rotate(${p.rot} ${p.x} ${p.y})`} fill={bloom} />
        ))}
        <Circle cx={512} cy={476} r={24} fill={center} />
      </G>
    </Svg>
  );
}
