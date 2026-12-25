import { Platform, useWindowDimensions } from 'react-native';

// Desktop web layout: a sidebar for navigation and a centred content column.
// Phones (and narrow browser windows) keep the mobile layout with the floating tab bar.
export const WIDE_MIN = 1024;
export const CONTENT_MAX = 880;
export const SIDEBAR_WIDTH = 264;

export function useWide() {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= WIDE_MIN;
}

// Width a screen's content actually gets: the centred column beside the sidebar on desktop,
// the whole window elsewhere. Use it instead of the window width to size cards and grids.
export function useContentWidth() {
  const { width } = useWindowDimensions();
  const wide = Platform.OS === 'web' && width >= WIDE_MIN;
  return wide ? Math.min(CONTENT_MAX, width - SIDEBAR_WIDTH) : width;
}
