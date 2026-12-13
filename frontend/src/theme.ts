import { Platform } from 'react-native';

export const colors = {
  bg: '#FAF7F2',
  surface: '#FFFFFF',
  surfaceAlt: '#F4EFE8',
  forest: '#183B27',
  forestDeep: '#10281B',
  forestSoft: '#28543B',
  sage: '#DFEADE',
  sageSoft: '#EEF5ED',
  pillBadge: '#EAF3E9',
  blush: '#F7DDD6',
  blushDeep: '#E8A598',
  // Warm accent for text/icons/fills. 5.4:1 on bg, 5.7:1 on surface, 4.6:1 on sage (was #C86E53, 3.4:1).
  terracotta: '#A04F37',
  // Gold is a fill colour (bars, sow cells, stars). For gold-toned TEXT or icons use goldText.
  gold: '#D4A85A',
  goldText: '#7D5B1C', // 5.8:1 on bg, 5.2:1 on goldSoft
  goldSoft: '#F5EBD7',
  ink: '#15241C', // 15.1:1 on bg - headings, values
  text: '#34453B', // 9.5:1 on bg - body copy
  // Secondary text (captions, hints, meta). 5.6:1 on bg, 6.0:1 on surface, 4.85:1 on sage.
  muted: '#56675D',
  // Tertiary only: placeholders, disabled labels, decorative icons/chevrons. 3.4:1 on bg, 3.6:1 on surface.
  // Never for text people need to read - use muted.
  faint: '#7C8A82',
  // Placeholder text in inputs (often real guidance: formats, prompts). 4.9:1 on surface, 4.6:1 on bg.
  placeholder: '#66746C',
  line: '#E7E0D3', // hairline dividers / card borders (decorative)
  // Soft outlines of labelled controls and selectable tiles (chips, option cards), where the
  // label/content identifies the control. Not enough on its own for a bare field edge.
  lineStrong: '#D3C9B8',
  // Edge of text fields, whose white fill barely differs from bg (1.05:1): the border is the
  // only visible boundary, so it meets WCAG 1.4.11 non-text contrast. 3.4:1 on surface, 3.1:1 on bg.
  inputBorder: '#958B7B',
  white: '#FFFFFF',
  // 5.85:1 on bg, 5.0:1 on dangerSoft (was #B4483C, 4.3:1 on dangerSoft).
  danger: '#A63E32',
  dangerSoft: '#F7E1DD',
  // White-on-dark text tiers (hero images, forest cards). Use these instead of ad-hoc rgba().
  onDark: '#FFFFFF',
  onDarkMuted: 'rgba(255,255,255,0.88)', // >= 9:1 on forest
  // Skeleton placeholder fills.
  skeleton: '#ECE6DB',
  skeletonHighlight: '#F6F2EA',
  overlay: 'rgba(12, 26, 17, 0.58)',
  // Auth and onboarding surfaces.
  scrim: 'rgba(8, 20, 13, 0.62)',
  selected: '#F1F6EF',
  hairline: '#EDE7DC',
};

export const fonts = {
  serif: 'DMSerifDisplay_400Regular',
  serifItalic: 'DMSerifDisplay_400Regular_Italic',
  regular: 'DMSans_400Regular',
  medium: 'DMSans_500Medium',
  semibold: 'DMSans_600SemiBold',
  bold: 'DMSans_700Bold',
};

// Motion timings (ms). Ease-out, short; see components/motion.tsx.
export const motion = { fast: 160, base: 240, slow: 340, stagger: 45, maxStaggerItems: 8 };

export const radius = { sm: 10, md: 16, lg: 22, xl: 28, pill: 999 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, gutter: 20, page: 24, xxxl: 32, huge: 40 };

// Height of text fields and primary buttons.
export const CONTROL_HEIGHT = 54;

export const shadow = Platform.select({
  android: { elevation: 3, shadowColor: '#1F3D2B' },
  default: { shadowColor: '#1F3D2B', shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } },
})!;

export const softShadow = Platform.select({
  android: { elevation: 1.5, shadowColor: '#1F3D2B' },
  default: { shadowColor: '#1F3D2B', shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
})!;

// Room left at the bottom of tab screens for the floating tab bar.
export const TAB_BAR_SPACE = 112;
