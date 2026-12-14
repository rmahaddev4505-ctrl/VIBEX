export type ColorMode = 'dark' | 'light';

export type ThemePresetId =
  | 'dark-green'
  | 'vibex-crimson'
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

export const THEME_STORAGE_KEY = 'vibex_theme_state_v1';

export const DEFAULT_CUSTOM_THEME: CustomThemeConfig = {
  accent: '#10b981',
  accent2: '#14b8a6',
  surfaceTint: '#06150f',
  fontScale: 'normal',
  radiusScale: 'smooth',
};

export const DEFAULT_THEME_STATE: ThemeState = {
  mode: 'dark',
  preset: 'dark-green',
  custom: { ...DEFAULT_CUSTOM_THEME },
};

export const THEME_PRESETS: ThemePresetDefinition[] = [
  {
    id: 'dark-green',
    name: 'Dark Green',
    tagline: 'Deep forest emerald & crisp mint',
    swatches: ['#06130d', '#10b981', '#34d399'],
    dark: {
      bg: '#040b08',
      surface: '#07140e',
      elevated: '#0d2017',
      input: '#091811',
      border: '#193b2b',
      borderSubtle: '#11291e',
      text: '#ecf7f1',
      muted: '#8eb29f',
      accent: '#10b981',
      accentHover: '#34d399',
      accentFg: '#031a10',
      accentSoft: '#0b291c',
      accentText: '#34d399',
      accent2: '#2dd4bf',
      accent2Soft: '#0a2524',
      accent2Text: '#5eead4',
      userBg: '#0c2419',
      userBorder: '#1d563c',
      assistantBg: '#07140e',
      codeBg: '#040d09',
      codeInlineBg: '#10281d',
      codeInlineText: '#6ee7b7',
      danger: '#f43f5e',
      dangerSoft: '#280c14',
      dangerText: '#fda4af',
      titleFrom: '#34d399',
      titleTo: '#14b8a6',
      scrollTrack: '#050d09',
      scrollThumb: '#1b3f2e',
    },
    light: {
      bg: '#f3f9f5',
      surface: '#ffffff',
      elevated: '#e6f3ec',
      input: '#ffffff',
      border: '#c6dfd1',
      borderSubtle: '#dcece3',
      text: '#0c2117',
      muted: '#486858',
      accent: '#059669',
      accentHover: '#047857',
      accentFg: '#ffffff',
      accentSoft: '#d8f3e5',
      accentText: '#047857',
      accent2: '#0d9488',
      accent2Soft: '#d5f1ee',
      accent2Text: '#0f766e',
      userBg: '#e1f4ea',
      userBorder: '#9fd8bc',
      assistantBg: '#ffffff',
      codeBg: '#edf6f1',
      codeInlineBg: '#dff0e7',
      codeInlineText: '#065f46',
      danger: '#dc2626',
      dangerSoft: '#fee2e2',
      dangerText: '#b91c1c',
      titleFrom: '#047857',
      titleTo: '#0d9488',
      scrollTrack: '#ebf5ef',
      scrollThumb: '#a9ccb9',
    },
  },
  {
    id: 'vibex-crimson',
    name: 'Vibex Crimson',
    tagline: 'Signature obsidian, crimson & electric blue',
    swatches: ['#09090e', '#ff1744', '#2979ff'],
    dark: {
      bg: '#050507',
      surface: '#0a0b10',
      elevated: '#12141e',
      input: '#0c0d14',
      border: '#271a24',
      borderSubtle: '#1a1e2c',
      text: '#f2f4f8',
      muted: '#949db0',
      accent: '#ff1744',
      accentHover: '#ff4569',
      accentFg: '#ffffff',
      accentSoft: '#220a11',
      accentText: '#ff5c7c',
      accent2: '#2979ff',
      accent2Soft: '#0b1b36',
      accent2Text: '#60a5fa',
      userBg: '#160a10',
      userBorder: '#4c1625',
      assistantBg: '#0a0c13',
      codeBg: '#07080d',
      codeInlineBg: '#181522',
      codeInlineText: '#ff9eb1',
      danger: '#ff1744',
      dangerSoft: '#240a11',
      dangerText: '#ff8da3',
      titleFrom: '#ff1744',
      titleTo: '#2979ff',
      scrollTrack: '#07070a',
      scrollThumb: '#2e1b24',
    },
    light: {
      bg: '#f7f7fa',
      surface: '#ffffff',
      elevated: '#eef0f6',
      input: '#ffffff',
      border: '#d6dae6',
      borderSubtle: '#e6e9f2',
      text: '#11131c',
      muted: '#555e73',
      accent: '#e11d48',
      accentHover: '#be123c',
      accentFg: '#ffffff',
      accentSoft: '#ffe4ea',
      accentText: '#be123c',
      accent2: '#2563eb',
      accent2Soft: '#dbeafe',
      accent2Text: '#1d4ed8',
      userBg: '#fff0f3',
      userBorder: '#f7b8c6',
      assistantBg: '#ffffff',
      codeBg: '#f1f3f8',
      codeInlineBg: '#e9ecf5',
      codeInlineText: '#9f1239',
      danger: '#dc2626',
      dangerSoft: '#fee2e2',
      dangerText: '#b91c1c',
      titleFrom: '#e11d48',
      titleTo: '#2563eb',
      scrollTrack: '#eff1f6',
      scrollThumb: '#c5cbd9',
    },
  },
  {
    id: 'midnight-cobalt',
    name: 'Midnight Cobalt',
    tagline: 'Deep ocean navy & sapphire clarity',
    swatches: ['#060d1a', '#3b82f6', '#38bdf8'],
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
      assistantBg: '#0a1224',
      codeBg: '#060c19',
      codeInlineBg: '#122240',
      codeInlineText: '#93c5fd',
      danger: '#f43f5e',
      dangerSoft: '#280c14',
      dangerText: '#fda4af',
      titleFrom: '#60a5fa',
      titleTo: '#38bdf8',
      scrollTrack: '#070e1c',
      scrollThumb: '#1f3661',
    },
    light: {
      bg: '#f3f7fc',
      surface: '#ffffff',
      elevated: '#e7effa',
      input: '#ffffff',
      border: '#c7d8ef',
      borderSubtle: '#dce7f7',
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
      userBorder: '#a8c8fa',
      assistantBg: '#ffffff',
      codeBg: '#edf3fb',
      codeInlineBg: '#e0eaf8',
      codeInlineText: '#1e40af',
      danger: '#dc2626',
      dangerSoft: '#fee2e2',
      dangerText: '#b91c1c',
      titleFrom: '#1d4ed8',
      titleTo: '#0284c7',
      scrollTrack: '#eaf1fa',
      scrollThumb: '#b1c7e4',
    },
  },
  {
    id: 'obsidian-amber',
    name: 'Obsidian Amber',
    tagline: 'Warm graphite & solar gold',
    swatches: ['#100d09', '#f59e0b', '#fb923c'],
    dark: {
      bg: '#0b0907',
      surface: '#14110d',
      elevated: '#1f1a14',
      input: '#17130e',
      border: '#382c1d',
      borderSubtle: '#261e14',
      text: '#f8f4ee',
      muted: '#b3a48f',
      accent: '#f59e0b',
      accentHover: '#fbbf24',
      accentFg: '#1a1102',
      accentSoft: '#2d200a',
      accentText: '#fbbf24',
      accent2: '#fb923c',
      accent2Soft: '#2c190c',
      accent2Text: '#fdba74',
      userBg: '#241b0e',
      userBorder: '#573d17',
      assistantBg: '#14110d',
      codeBg: '#0d0b08',
      codeInlineBg: '#241d14',
      codeInlineText: '#fcd34d',
      danger: '#f43f5e',
      dangerSoft: '#2b0d14',
      dangerText: '#fda4af',
      titleFrom: '#fbbf24',
      titleTo: '#fb923c',
      scrollTrack: '#0f0c09',
      scrollThumb: '#3d2f1e',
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
      assistantBg: '#ffffff',
      codeBg: '#f5efe5',
      codeInlineBg: '#ede4d5',
      codeInlineText: '#92400e',
      danger: '#dc2626',
      dangerSoft: '#fee2e2',
      dangerText: '#b91c1c',
      titleFrom: '#b45309',
      titleTo: '#ea580c',
      scrollTrack: '#f2eadf',
      scrollThumb: '#d1bfa2',
    },
  },
  {
    id: 'royal-violet',
    name: 'Royal Slate',
    tagline: 'Minimal graphite & ultraviolet',
    swatches: ['#0d0b16', '#8b5cf6', '#c084fc'],
    dark: {
      bg: '#08070f',
      surface: '#100e1c',
      elevated: '#19162b',
      input: '#121021',
      border: '#2c254a',
      borderSubtle: '#1e1a36',
      text: '#f3f1fb',
      muted: '#a29ab8',
      accent: '#8b5cf6',
      accentHover: '#a78bfa',
      accentFg: '#ffffff',
      accentSoft: '#1f163b',
      accentText: '#a78bfa',
      accent2: '#c084fc',
      accent2Soft: '#26153b',
      accent2Text: '#d8b4fe',
      userBg: '#1b1433',
      userBorder: '#433275',
      assistantBg: '#100e1c',
      codeBg: '#090812',
      codeInlineBg: '#1c1833',
      codeInlineText: '#c4b5fd',
      danger: '#f43f5e',
      dangerSoft: '#280c14',
      dangerText: '#fda4af',
      titleFrom: '#a78bfa',
      titleTo: '#ec4899',
      scrollTrack: '#0b0914',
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
      assistantBg: '#ffffff',
      codeBg: '#f1eef9',
      codeInlineBg: '#e7e1f7',
      codeInlineText: '#5b21b6',
      danger: '#dc2626',
      dangerSoft: '#fee2e2',
      dangerText: '#b91c1c',
      titleFrom: '#6d28d9',
      titleTo: '#c026d3',
      scrollTrack: '#efeaf9',
      scrollThumb: '#c4b5e6',
    },
  },
];

// --- Hex color helpers for WCAG-safe dynamic Custom Theme derivation ---

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function normalizeHex(hex: string, fallback = '#10b981'): string {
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
  return relativeLuminance(bgHex) > 0.42 ? '#08110c' : '#ffffff';
}

export function buildCustomPalette(
  custom: CustomThemeConfig,
  mode: ColorMode
): ThemePaletteTokens {
  const accent = normalizeHex(custom.accent, DEFAULT_CUSTOM_THEME.accent);
  const accent2 = normalizeHex(custom.accent2, DEFAULT_CUSTOM_THEME.accent2);
  const tint = normalizeHex(custom.surfaceTint, DEFAULT_CUSTOM_THEME.surfaceTint);

  if (mode === 'dark') {
    const bg = mixHex('#050708', tint, 0.35);
    const surface = mixHex('#0a0e10', tint, 0.42);
    const elevated = mixHex('#12191c', tint, 0.45);
    const border = mixHex('#243036', accent, 0.26);
    const accentText = mixHex(accent, '#ffffff', 0.35);
    const accent2Text = mixHex(accent2, '#ffffff', 0.38);

    return {
      bg,
      surface,
      elevated,
      input: mixHex(surface, elevated, 0.35),
      border,
      borderSubtle: mixHex(surface, border, 0.55),
      text: '#f0f5f3',
      muted: mixHex('#93a3ad', tint, 0.15),
      accent,
      accentHover: mixHex(accent, '#ffffff', 0.16),
      accentFg: readableForeground(accent),
      accentSoft: mixHex(surface, accent, 0.2),
      accentText,
      accent2,
      accent2Soft: mixHex(surface, accent2, 0.18),
      accent2Text,
      userBg: mixHex(surface, accent, 0.16),
      userBorder: mixHex(border, accent, 0.45),
      assistantBg: surface,
      codeBg: mixHex('#030506', bg, 0.5),
      codeInlineBg: mixHex(elevated, accent, 0.14),
      codeInlineText: mixHex(accent, '#ffffff', 0.48),
      danger: '#f43f5e',
      dangerSoft: '#280c14',
      dangerText: '#fda4af',
      titleFrom: accentText,
      titleTo: accent2Text,
      scrollTrack: bg,
      scrollThumb: border,
    };
  }

  // Light / Bright mode derived cleanly from custom colors
  const bg = mixHex('#f6f8f9', tint, 0.06);
  const surface = '#ffffff';
  const elevated = mixHex('#ebf0f2', accent, 0.09);
  const border = mixHex('#cfd8dc', accent, 0.18);
  const accentDarkened =
    relativeLuminance(accent) > 0.38 ? mixHex(accent, '#000000', 0.35) : accent;
  const accent2Darkened =
    relativeLuminance(accent2) > 0.38 ? mixHex(accent2, '#000000', 0.35) : accent2;

  return {
    bg,
    surface,
    elevated,
    input: '#ffffff',
    border,
    borderSubtle: mixHex('#e6ecef', accent, 0.08),
    text: '#101917',
    muted: '#4d605b',
    accent: accentDarkened,
    accentHover: mixHex(accentDarkened, '#000000', 0.15),
    accentFg: readableForeground(accentDarkened),
    accentSoft: mixHex('#ffffff', accent, 0.16),
    accentText: mixHex(accentDarkened, '#000000', 0.14),
    accent2: accent2Darkened,
    accent2Soft: mixHex('#ffffff', accent2, 0.16),
    accent2Text: mixHex(accent2Darkened, '#000000', 0.14),
    userBg: mixHex('#ffffff', accent, 0.11),
    userBorder: mixHex('#ffffff', accent, 0.38),
    assistantBg: '#ffffff',
    codeBg: mixHex('#eff3f5', accent, 0.05),
    codeInlineBg: mixHex('#e4ecef', accent, 0.1),
    codeInlineText: mixHex(accentDarkened, '#000000', 0.25),
    danger: '#dc2626',
    dangerSoft: '#fee2e2',
    dangerText: '#b91c1c',
    titleFrom: accentDarkened,
    titleTo: accent2Darkened,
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
  sharp: '0.5rem',
  smooth: '1rem',
  rounded: '1.35rem',
};

export function loadThemeState(): ThemeState {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_THEME_STATE, custom: { ...DEFAULT_CUSTOM_THEME } };
    const parsed = JSON.parse(raw) as Partial<ThemeState>;
    const mode: ColorMode = parsed.mode === 'light' ? 'light' : 'dark';
    const validPresets: ThemePresetId[] = [
      'dark-green',
      'vibex-crimson',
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
