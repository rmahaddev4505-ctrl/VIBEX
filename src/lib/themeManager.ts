export type ColorMode = 'dark' | 'light';

export type ThemePresetId =
  | 'pure-black'
  | 'graphite-slate'
  | 'midnight-cobalt'
  | 'obsidian-amber'
  | 'royal-violet'
  | 'custom';

export type FontScaleOption = 'compact' | 'normal' | 'large';
export type RadiusScaleOption = 'sharp' | 'smooth' | 'rounded';

export interface CustomThemeConfig {
  accent: string;
  accent2: string;
  surfaceTint: string;
  fontScale: FontScaleOption;
  radiusScale: RadiusScaleOption;
}

export interface ThemeState {
  mode: ColorMode;
  preset: ThemePresetId;
  custom: CustomThemeConfig;
}

export interface ThemePaletteTokens {
  bg: string;
  surface: string;
  elevated: string;
  input: string;
  border: string;
  borderSubtle: string;
  text: string;
  muted: string;
  accent: string;
  accentHover: string;
  accentFg: string;
  accentSoft: string;
  accentText: string;
  accent2: string;
  accent2Soft: string;
  accent2Text: string;
  userBg: string;
  userBorder: string;
  assistantBg: string;
  codeBg: string;
  codeInlineBg: string;
  codeInlineText: string;
  danger: string;
  dangerSoft: string;
  dangerText: string;
  titleFrom: string;
  titleTo: string;
  scrollTrack: string;
  scrollThumb: string;
}

export interface ThemePresetDefinition {
  id: Exclude<ThemePresetId, 'custom'>;
  name: string;
  tagline: string;
  swatches: [string, string, string];
  dark: ThemePaletteTokens;
  light: ThemePaletteTokens;
}

export const THEME_STORAGE_KEY = 'vibex_theme_state_v2';

export const DEFAULT_CUSTOM_THEME: CustomThemeConfig = {
  accent: '#2563eb',
  accent2: '#60a5fa',
  surfaceTint: '#000000',
  fontScale: 'normal',
  radiusScale: 'smooth',
};

export const DEFAULT_THEME_STATE: ThemeState = {
  mode: 'dark',
  preset: 'pure-black',
  custom: { ...DEFAULT_CUSTOM_THEME },
};

export const THEME_PRESETS: ThemePresetDefinition[] = [
  {
    id: 'pure-black',
    name: 'Pure Black',
    tagline: 'OLED pitch black & crisp blue accent',
    swatches: ['#000000', '#1c1c1e', '#2563eb'],
    dark: {
      bg: '#000000',
      surface: '#060606',
      elevated: '#18181b',
      input: '#1c1c1e',
      border: '#27272a',
      borderSubtle: '#171719',
      text: '#f4f4f5',
      muted: '#8e8e93',
      accent: '#2563eb',
      accentHover: '#3b82f6',
      accentFg: '#ffffff',
      accentSoft: '#172554',
      accentText: '#60a5fa',
      accent2: '#38bdf8',
      accent2Soft: '#0c2334',
      accent2Text: '#7dd3fc',
      userBg: '#212124',
      userBorder: '#2e2e32',
      assistantBg: '#000000',
      codeBg: '#0d0d0f',
      codeInlineBg: '#1c1c1f',
      codeInlineText: '#e4e4e7',
      danger: '#ef4444',
      dangerSoft: '#2a1215',
      dangerText: '#fca5a5',
      titleFrom: '#ffffff',
      titleTo: '#d4d4d8',
      scrollTrack: '#000000',
      scrollThumb: '#2e2e32',
    },
    light: {
      bg: '#ffffff',
      surface: '#f9f9fa',
      elevated: '#f1f1f3',
      input: '#f4f4f6',
      border: '#e4e4e7',
      borderSubtle: '#ededf0',
      text: '#09090b',
      muted: '#71717a',
      accent: '#2563eb',
      accentHover: '#1d4ed8',
      accentFg: '#ffffff',
      accentSoft: '#eff6ff',
      accentText: '#1d4ed8',
      accent2: '#0284c7',
      accent2Soft: '#f0f9ff',
      accent2Text: '#0369a1',
      userBg: '#f4f4f5',
      userBorder: '#e4e4e7',
      assistantBg: '#ffffff',
      codeBg: '#f4f4f5',
      codeInlineBg: '#ededf0',
      codeInlineText: '#18181b',
      danger: '#dc2626',
      dangerSoft: '#fee2e2',
      dangerText: '#b91c1c',
      titleFrom: '#09090b',
      titleTo: '#3f3f46',
      scrollTrack: '#fafafa',
      scrollThumb: '#d4d4d8',
    },
  },
  {
    id: 'graphite-slate',
    name: 'Graphite',
    tagline: 'Soft studio charcoal & monochrome white',
    swatches: ['#111113', '#27272a', '#e4e4e7'],
    dark: {
      bg: '#0e0e10',
      surface: '#141417',
      elevated: '#1e1e22',
      input: '#1c1c20',
      border: '#2d2d33',
      borderSubtle: '#202025',
      text: '#f5f5f7',
      muted: '#9a9aa4',
      accent: '#f4f4f5',
      accentHover: '#ffffff',
      accentFg: '#09090b',
      accentSoft: '#242429',
      accentText: '#f4f4f5',
      accent2: '#a1a1aa',
      accent2Soft: '#202024',
      accent2Text: '#d4d4d8',
      userBg: '#232329',
      userBorder: '#32323a',
      assistantBg: '#0e0e10',
      codeBg: '#121216',
      codeInlineBg: '#222228',
      codeInlineText: '#f4f4f5',
      danger: '#ef4444',
      dangerSoft: '#2a1215',
      dangerText: '#fca5a5',
      titleFrom: '#ffffff',
      titleTo: '#a1a1aa',
      scrollTrack: '#0e0e10',
      scrollThumb: '#32323a',
    },
    light: {
      bg: '#fafafa',
      surface: '#ffffff',
      elevated: '#f2f2f5',
      input: '#ffffff',
      border: '#dedee4',
      borderSubtle: '#ececf0',
      text: '#111114',
      muted: '#666672',
      accent: '#18181b',
      accentHover: '#27272a',
      accentFg: '#ffffff',
      accentSoft: '#ededf0',
      accentText: '#18181b',
      accent2: '#52525b',
      accent2Soft: '#f4f4f5',
      accent2Text: '#3f3f46',
      userBg: '#f0f0f3',
      userBorder: '#dedee4',
      assistantBg: '#fafafa',
      codeBg: '#f2f2f5',
      codeInlineBg: '#e8e8ee',
      codeInlineText: '#18181b',
      danger: '#dc2626',
      dangerSoft: '#fee2e2',
      dangerText: '#b91c1c',
      titleFrom: '#111114',
      titleTo: '#52525b',
      scrollTrack: '#f4f4f6',
      scrollThumb: '#d1d1d8',
    },
  },
  {
    id: 'midnight-cobalt',
    name: 'Midnight Cobalt',
    tagline: 'Deep ocean navy & sapphire clarity',
    swatches: ['#050914', '#3b82f6', '#38bdf8'],
    dark: {
      bg: '#050914',
      surface: '#0a1224',
      elevated: '#111d36',
      input: '#0c162b',
      border: '#1e335c',
      borderSubtle: '#152544',
      text: '#edf3ff',
      muted: '#8ea5cc',
      accent: '#3b82f6',
      accentHover: '#60a5fa',
      accentFg: '#ffffff',
      accentSoft: '#0f2347',
      accentText: '#60a5fa',
      accent2: '#38bdf8',
      accent2Soft: '#0b263c',
      accent2Text: '#7dd3fc',
      userBg: '#0e2040',
      userBorder: '#234a87',
      assistantBg: '#050914',
      codeBg: '#070e1c',
      codeInlineBg: '#122240',
      codeInlineText: '#93c5fd',
      danger: '#f43f5e',
      dangerSoft: '#280c14',
      dangerText: '#fda4af',
      titleFrom: '#ffffff',
      titleTo: '#93c5fd',
      scrollTrack: '#050914',
      scrollThumb: '#1f3661',
    },
    light: {
      bg: '#f5f8fd',
      surface: '#ffffff',
      elevated: '#e9f0fa',
      input: '#ffffff',
      border: '#cbd9ef',
      borderSubtle: '#e0e9f7',
      text: '#0e1b33',
      muted: '#4b6184',
      accent: '#2563eb',
      accentHover: '#1d4ed8',
      accentFg: '#ffffff',
      accentSoft: '#dbeafe',
      accentText: '#1d4ed8',
      accent2: '#0284c7',
      accent2Soft: '#e0f2fe',
      accent2Text: '#0369a1',
      userBg: '#e4efff',
      userBorder: '#b2cdfa',
      assistantBg: '#f5f8fd',
      codeBg: '#edf3fb',
      codeInlineBg: '#e0eaf8',
      codeInlineText: '#1e40af',
      danger: '#dc2626',
      dangerSoft: '#fee2e2',
      dangerText: '#b91c1c',
      titleFrom: '#0e1b33',
      titleTo: '#1d4ed8',
      scrollTrack: '#eef3fa',
      scrollThumb: '#b5cae6',
    },
  },
  {
    id: 'obsidian-amber',
    name: 'Obsidian Amber',
    tagline: 'Warm carbon & solar gold',
    swatches: ['#090806', '#f59e0b', '#fb923c'],
    dark: {
      bg: '#090806',
      surface: '#12100d',
      elevated: '#1d1914',
      input: '#17140f',
      border: '#33281b',
      borderSubtle: '#221b12',
      text: '#f8f4ee',
      muted: '#a89c8a',
      accent: '#f59e0b',
      accentHover: '#fbbf24',
      accentFg: '#1a1102',
      accentSoft: '#2b1e0a',
      accentText: '#fbbf24',
      accent2: '#fb923c',
      accent2Soft: '#2a180b',
      accent2Text: '#fdba74',
      userBg: '#211a10',
      userBorder: '#473316',
      assistantBg: '#090806',
      codeBg: '#0e0c09',
      codeInlineBg: '#241d14',
      codeInlineText: '#fcd34d',
      danger: '#f43f5e',
      dangerSoft: '#2b0d14',
      dangerText: '#fda4af',
      titleFrom: '#ffffff',
      titleTo: '#fcd34d',
      scrollTrack: '#090806',
      scrollThumb: '#382c1d',
    },
    light: {
      bg: '#faf7f2',
      surface: '#ffffff',
      elevated: '#f3ece0',
      input: '#ffffff',
      border: '#dfd2bc',
      borderSubtle: '#ece3d4',
      text: '#1f180e',
      muted: '#6b5b45',
      accent: '#d97706',
      accentHover: '#b45309',
      accentFg: '#ffffff',
      accentSoft: '#fef3c7',
      accentText: '#b45309',
      accent2: '#ea580c',
      accent2Soft: '#ffedd5',
      accent2Text: '#c2410c',
      userBg: '#fef4e2',
      userBorder: '#f2ca8a',
      assistantBg: '#faf7f2',
      codeBg: '#f5efe5',
      codeInlineBg: '#ede4d5',
      codeInlineText: '#92400e',
      danger: '#dc2626',
      dangerSoft: '#fee2e2',
      dangerText: '#b91c1c',
      titleFrom: '#1f180e',
      titleTo: '#b45309',
      scrollTrack: '#f2eadf',
      scrollThumb: '#d1bfa2',
    },
  },
  {
    id: 'royal-violet',
    name: 'Royal Slate',
    tagline: 'Minimal onyx & ultraviolet',
    swatches: ['#07060c', '#8b5cf6', '#c084fc'],
    dark: {
      bg: '#07060c',
      surface: '#0f0d19',
      elevated: '#181529',
      input: '#131122',
      border: '#2b2447',
      borderSubtle: '#1d1833',
      text: '#f3f1fb',
      muted: '#9d95b5',
      accent: '#8b5cf6',
      accentHover: '#a78bfa',
      accentFg: '#ffffff',
      accentSoft: '#1f163b',
      accentText: '#a78bfa',
      accent2: '#c084fc',
      accent2Soft: '#26153b',
      accent2Text: '#d8b4fe',
      userBg: '#1b1433',
      userBorder: '#3e2f6e',
      assistantBg: '#07060c',
      codeBg: '#0c0a15',
      codeInlineBg: '#1c1833',
      codeInlineText: '#c4b5fd',
      danger: '#f43f5e',
      dangerSoft: '#280c14',
      dangerText: '#fda4af',
      titleFrom: '#ffffff',
      titleTo: '#c4b5fd',
      scrollTrack: '#07060c',
      scrollThumb: '#312952',
    },
    light: {
      bg: '#f7f5fc',
      surface: '#ffffff',
      elevated: '#eee9f9',
      input: '#ffffff',
      border: '#d6cdf0',
      borderSubtle: '#e6e0f7',
      text: '#171229',
      muted: '#5e5478',
      accent: '#7c3aed',
      accentHover: '#6d28d9',
      accentFg: '#ffffff',
      accentSoft: '#ede9fe',
      accentText: '#6d28d9',
      accent2: '#9333ea',
      accent2Soft: '#f3e8ff',
      accent2Text: '#7e22ce',
      userBg: '#f0ebfe',
      userBorder: '#c4b5fd',
      assistantBg: '#f7f5fc',
      codeBg: '#f1eef9',
      codeInlineBg: '#e7e1f7',
      codeInlineText: '#5b21b6',
      danger: '#dc2626',
      dangerSoft: '#fee2e2',
      dangerText: '#b91c1c',
      titleFrom: '#171229',
      titleTo: '#6d28d9',
      scrollTrack: '#efeaf9',
      scrollThumb: '#c4b5e6',
    },
  },
];

// --- Hex color helpers for WCAG-safe dynamic Custom Theme derivation ---

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function normalizeHex(hex: string, fallback = '#2563eb'): string {
  const cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return `#${cleaned[0]}${cleaned[0]}${cleaned[1]}${cleaned[1]}${cleaned[2]}${cleaned[2]}`.toLowerCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned}`.toLowerCase();
  }
  return fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = normalizeHex(hex).slice(1);
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function mixHex(a: string, b: string, weightB: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(r1 * (1 - w) + r2 * w, g1 * (1 - w) + g2 * w, b1 * (1 - w) + b2 * w);
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function readableForeground(bgHex: string): string {
  return relativeLuminance(bgHex) > 0.42 ? '#09090b' : '#ffffff';
}

export function buildCustomPalette(
  custom: CustomThemeConfig,
  mode: ColorMode
): ThemePaletteTokens {
  const accent = normalizeHex(custom.accent, DEFAULT_CUSTOM_THEME.accent);
  const accent2 = normalizeHex(custom.accent2, DEFAULT_CUSTOM_THEME.accent2);
  const tint = normalizeHex(custom.surfaceTint, DEFAULT_CUSTOM_THEME.surfaceTint);

  if (mode === 'dark') {
    const bg = mixHex('#000000', tint, 0.35);
    const surface = mixHex('#08080a', tint, 0.42);
    const elevated = mixHex('#18181b', tint, 0.45);
    const border = mixHex('#27272a', accent, 0.22);
    const accentText = mixHex(accent, '#ffffff', 0.32);
    const accent2Text = mixHex(accent2, '#ffffff', 0.35);

    return {
      bg,
      surface,
      elevated,
      input: mixHex('#1c1c1e', tint, 0.35),
      border,
      borderSubtle: mixHex(surface, border, 0.5),
      text: '#f4f4f5',
      muted: mixHex('#8e8e93', tint, 0.12),
      accent,
      accentHover: mixHex(accent, '#ffffff', 0.14),
      accentFg: readableForeground(accent),
      accentSoft: mixHex(surface, accent, 0.22),
      accentText,
      accent2,
      accent2Soft: mixHex(surface, accent2, 0.18),
      accent2Text,
      userBg: mixHex('#212124', accent, 0.1),
      userBorder: mixHex(border, accent, 0.3),
      assistantBg: bg,
      codeBg: mixHex('#0c0c0e', bg, 0.5),
      codeInlineBg: mixHex(elevated, accent, 0.12),
      codeInlineText: mixHex(accent, '#ffffff', 0.48),
      danger: '#ef4444',
      dangerSoft: '#2a1215',
      dangerText: '#fca5a5',
      titleFrom: '#ffffff',
      titleTo: accentText,
      scrollTrack: bg,
      scrollThumb: border,
    };
  }

  const bg = mixHex('#ffffff', tint, 0.03);
  const surface = '#f9f9fa';
  const elevated = mixHex('#f1f1f3', accent, 0.07);
  const border = mixHex('#d8d8de', accent, 0.15);
  const accentDarkened =
    relativeLuminance(accent) > 0.38 ? mixHex(accent, '#000000', 0.35) : accent;
  const accent2Darkened =
    relativeLuminance(accent2) > 0.38 ? mixHex(accent2, '#000000', 0.35) : accent2;

  return {
    bg,
    surface,
    elevated,
    input: '#f4f4f6',
    border,
    borderSubtle: mixHex('#ececf0', accent, 0.06),
    text: '#09090b',
    muted: '#6b6b76',
    accent: accentDarkened,
    accentHover: mixHex(accentDarkened, '#000000', 0.15),
    accentFg: readableForeground(accentDarkened),
    accentSoft: mixHex('#ffffff', accent, 0.14),
    accentText: mixHex(accentDarkened, '#000000', 0.12),
    accent2: accent2Darkened,
    accent2Soft: mixHex('#ffffff', accent2, 0.14),
    accent2Text: mixHex(accent2Darkened, '#000000', 0.12),
    userBg: mixHex('#f4f4f5', accent, 0.06),
    userBorder: mixHex('#e4e4e7', accent, 0.25),
    assistantBg: bg,
    codeBg: mixHex('#f4f4f5', accent, 0.04),
    codeInlineBg: mixHex('#ebebef', accent, 0.08),
    codeInlineText: mixHex(accentDarkened, '#000000', 0.25),
    danger: '#dc2626',
    dangerSoft: '#fee2e2',
    dangerText: '#b91c1c',
    titleFrom: '#09090b',
    titleTo: accentDarkened,
    scrollTrack: elevated,
    scrollThumb: border,
  };
}

export function resolveThemePalette(state: ThemeState): ThemePaletteTokens {
  if (state.preset === 'custom') {
    return buildCustomPalette(state.custom, state.mode);
  }
  const found =
    THEME_PRESETS.find((p) => p.id === state.preset) ?? THEME_PRESETS[0];
  return state.mode === 'dark' ? found.dark : found.light;
}

const FONT_SCALE_VALUES: Record<FontScaleOption, string> = {
  compact: '14px',
  normal: '15px',
  large: '16.5px',
};

const RADIUS_VALUES: Record<RadiusScaleOption, string> = {
  sharp: '0.625rem',
  smooth: '1.125rem',
  rounded: '1.5rem',
};

export function loadThemeState(): ThemeState {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_THEME_STATE, custom: { ...DEFAULT_CUSTOM_THEME } };
    const parsed = JSON.parse(raw) as Partial<ThemeState>;
    const mode: ColorMode = parsed.mode === 'light' ? 'light' : 'dark';
    const validPresets: ThemePresetId[] = [
      'pure-black',
      'graphite-slate',
      'midnight-cobalt',
      'obsidian-amber',
      'royal-violet',
      'custom',
    ];
    const preset: ThemePresetId =
      parsed.preset && validPresets.includes(parsed.preset)
        ? parsed.preset
        : DEFAULT_THEME_STATE.preset;
    const custom: CustomThemeConfig = {
      accent: normalizeHex(parsed.custom?.accent ?? DEFAULT_CUSTOM_THEME.accent),
      accent2: normalizeHex(parsed.custom?.accent2 ?? DEFAULT_CUSTOM_THEME.accent2),
      surfaceTint: normalizeHex(
        parsed.custom?.surfaceTint ?? DEFAULT_CUSTOM_THEME.surfaceTint
      ),
      fontScale:
        parsed.custom?.fontScale === 'compact' ||
        parsed.custom?.fontScale === 'large'
          ? parsed.custom.fontScale
          : 'normal',
      radiusScale:
        parsed.custom?.radiusScale === 'sharp' ||
        parsed.custom?.radiusScale === 'rounded'
          ? parsed.custom.radiusScale
          : 'smooth',
    };
    return { mode, preset, custom };
  } catch {
    return { ...DEFAULT_THEME_STATE, custom: { ...DEFAULT_CUSTOM_THEME } };
  }
}

export function saveThemeState(state: ThemeState): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function applyThemeToDocument(state: ThemeState): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const palette = resolveThemePalette(state);

  root.classList.toggle('dark', state.mode === 'dark');
  root.setAttribute('data-theme', state.preset);
  root.setAttribute('data-mode', state.mode);
  root.style.colorScheme = state.mode;

  const vars: Record<string, string> = {
    '--vb-bg': palette.bg,
    '--vb-surface': palette.surface,
    '--vb-elevated': palette.elevated,
    '--vb-input': palette.input,
    '--vb-border': palette.border,
    '--vb-border-subtle': palette.borderSubtle,
    '--vb-text': palette.text,
    '--vb-muted': palette.muted,
    '--vb-accent': palette.accent,
    '--vb-accent-hover': palette.accentHover,
    '--vb-accent-fg': palette.accentFg,
    '--vb-accent-soft': palette.accentSoft,
    '--vb-accent-text': palette.accentText,
    '--vb-accent2': palette.accent2,
    '--vb-accent2-soft': palette.accent2Soft,
    '--vb-accent2-text': palette.accent2Text,
    '--vb-user-bg': palette.userBg,
    '--vb-user-border': palette.userBorder,
    '--vb-assistant-bg': palette.assistantBg,
    '--vb-code-bg': palette.codeBg,
    '--vb-code-inline-bg': palette.codeInlineBg,
    '--vb-code-inline-text': palette.codeInlineText,
    '--vb-danger': palette.danger,
    '--vb-danger-soft': palette.dangerSoft,
    '--vb-danger-text': palette.dangerText,
    '--vb-title-from': palette.titleFrom,
    '--vb-title-to': palette.titleTo,
    '--vb-scroll-track': palette.scrollTrack,
    '--vb-scroll-thumb': palette.scrollThumb,
    '--vb-chat-font-size': FONT_SCALE_VALUES[state.custom.fontScale],
    '--vb-radius': RADIUS_VALUES[state.custom.radiusScale],
  };

  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value);
  }

  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute('content', palette.bg);
  }
}
