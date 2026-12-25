import type { Ionicons } from '@expo/vector-icons';

type IconName = keyof typeof Ionicons.glyphMap;

const ICONS: Record<string, IconName> = {
  sunny: 'sunny-outline',
  partly: 'partly-sunny-outline',
  cloudy: 'cloudy-outline',
  fog: 'cloudy-outline',
  rain: 'rainy-outline',
  snow: 'snow-outline',
  storm: 'thunderstorm-outline',
  night: 'moon-outline',
  'partly-night': 'cloudy-night-outline',
};

export const weatherIcon = (icon: string): IconName => ICONS[icon] ?? 'partly-sunny-outline';

export type SimpleSeason = 'winter' | 'spring' | 'summer' | 'autumn';

// Calendar season for copy like "Meet the winter edit." (1-12 → Dec-Feb winter, Mar-May spring,
// Jun-Aug summer, Sep-Nov autumn). The seasonal recommender keeps its own climate-zone logic.
export const seasonOfMonth = (month: number): SimpleSeason =>
  month === 12 || month <= 2 ? 'winter' : month <= 5 ? 'spring' : month <= 8 ? 'summer' : 'autumn';
