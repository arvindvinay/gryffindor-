import '@/global.css';

import { Platform } from 'react-native';

const shared = {
  recovery: { high: '#2FD28A', moderate: '#F5C04A', low: '#F2545B' },
  sleep: '#7C83FD',
  strain: '#FF8A3D',
  stress: '#E46FD0',
  stage: { awake: '#F2545B', rem: '#5BC0F8', light: '#7C83FD', deep: '#4338CA' },
} as const;

export const Colors = {
  light: {
    ...shared,
    text: '#0B0F14',
    textSecondary: '#5B6573',
    background: '#F4F6F9',
    card: '#FFFFFF',
    cardPressed: '#EEF1F5',
    border: '#E3E7ED',
    track: '#E6EAF0',
    accent: '#2563EB',
  },
  dark: {
    ...shared,
    text: '#F3F5F8',
    textSecondary: '#94A0B0',
    background: '#0B0F14',
    card: '#151B23',
    cardPressed: '#1C242E',
    border: '#232C37',
    track: '#232C37',
    accent: '#6EA8FF',
  },
} as const;

export type Theme = (typeof Colors)['light'] | (typeof Colors)['dark'];

export const Fonts = Platform.select({
  ios: { sans: 'system-ui', rounded: 'ui-rounded', mono: 'ui-monospace' },
  web: { sans: 'var(--font-display)', rounded: 'var(--font-rounded)', mono: 'var(--font-mono)' },
  default: { sans: 'normal', rounded: 'normal', mono: 'monospace' },
});

export const Spacing = { one: 4, two: 8, three: 12, four: 16, five: 24, six: 32 } as const;
export const Radius = { card: 20, pill: 999, small: 10 } as const;

/** Space the tab bar takes at the bottom of the screen (the web preview draws its own 56px bar). */
export const BottomTabInset = Platform.select({ ios: 50, android: 80, web: 64 }) ?? 0;
export const MaxContentWidth = 640;
