import React, { useEffect } from 'react';
import { Check, Moon, Palette, RotateCcw, SlidersHorizontal, Sun, X } from 'lucide-react';
import {
  DEFAULT_CUSTOM_THEME,
  THEME_PRESETS,
  type ColorMode,
  type CustomThemeConfig,
  type FontScaleOption,
  type RadiusScaleOption,
  type ThemePresetId,
  type ThemeState,
} from '../lib/themeManager';

interface ThemePickerModalProps {
  open: boolean;
  themeState: ThemeState;
  onClose: () => void;
  onChangeMode: (mode: ColorMode) => void;
  onSelectPreset: (preset: ThemePresetId) => void;
  onUpdateCustom: (patch: Partial<CustomThemeConfig>) => void;
  onResetTheme: () => void;
}

const QUICK_CUSTOM_SWATCHES = [
  { label: 'Forest Green', accent: '#10b981', accent2: '#14b8a6', surfaceTint: '#061a12' },
  { label: 'Pine Deep', accent: '#15803d', accent2: '#22c55e', surfaceTint: '#05170c' },
  { label: 'Teal Mint', accent: '#0d9488', accent2: '#38bdf8', surfaceTint: '#061a1c' },
  { label: 'Crimson', accent: '#ff1744', accent2: '#2979ff', surfaceTint: '#14080d' },
  { label: 'Amber Gold', accent: '#f59e0b', accent2: '#fb923c', surfaceTint: '#181108' },
  { label: 'Indigo', accent: '#6366f1', accent2: '#a855f7', surfaceTint: '#0e0c1f' },
];

export const ThemePickerModal: React.FC<ThemePickerModalProps> = ({
  open,
  themeState,
  onClose,
  onChangeMode,
  onSelectPreset,
  onUpdateCustom,
  onResetTheme,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isCustom = themeState.preset === 'custom';

  const handleCustomColorChange = (patch: Partial<CustomThemeConfig>) => {
    onUpdateCustom(patch);
    if (!isCustom) {
      onSelectPreset('custom');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Appearance and Custom Themes"
      data-testid="theme-picker-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-xs sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-surface)] text-[var(--vb-text)] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--vb-border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-[var(--vb-accent-text)]" />
            <h2 className="font-display text-base font-semibold tracking-wide text-[var(--vb-text)]">
              Themes &amp; Appearance
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onResetTheme}
              title="Reset to default Dark Green theme"
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--vb-muted)] transition-colors hover:text-[var(--vb-text)]"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close theme picker"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--vb-border)] text-[var(--vb-muted)] transition-colors hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          {/* Bright / Dark Mode Switch */}
          <div>
            <div className="mb-2 text-xs font-medium text-[var(--vb-muted)]">Mode</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="modal-bright-mode-btn"
                aria-pressed={themeState.mode === 'light'}
                onClick={() => onChangeMode('light')}
                className={`flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  themeState.mode === 'light'
                    ? 'border-[var(--vb-accent)] bg-[var(--vb-accent-soft)] text-[var(--vb-accent-text)]'
                    : 'border-[var(--vb-border)] bg-[var(--vb-elevated)] text-[var(--vb-muted)] hover:text-[var(--vb-text)]'
                }`}
              >
                <Sun className="h-4 w-4" />
                <span>Bright Mode</span>
              </button>
              <button
                type="button"
                data-testid="modal-dark-mode-btn"
                aria-pressed={themeState.mode === 'dark'}
                onClick={() => onChangeMode('dark')}
                className={`flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  themeState.mode === 'dark'
                    ? 'border-[var(--vb-accent)] bg-[var(--vb-accent-soft)] text-[var(--vb-accent-text)]'
                    : 'border-[var(--vb-border)] bg-[var(--vb-elevated)] text-[var(--vb-muted)] hover:text-[var(--vb-text)]'
                }`}
              >
                <Moon className="h-4 w-4" />
                <span>Dark Mode</span>
              </button>
            </div>
          </div>

          {/* Curated Color Themes */}
          <div>
            <div className="mb-2 text-xs font-medium text-[var(--vb-muted)]">Color Themes</div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {THEME_PRESETS.map((preset) => {
                const selected = themeState.preset === preset.id;
                const preview = themeState.mode === 'dark' ? preset.dark : preset.light;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`theme-preset-${preset.id}`}
                    aria-pressed={selected}
                    onClick={() => onSelectPreset(preset.id)}
                    className={`group flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                      selected
                        ? 'border-[var(--vb-accent)] bg-[var(--vb-accent-soft)]'
                        : 'border-[var(--vb-border)] bg-[var(--vb-elevated)] hover:border-[var(--vb-accent)]/60'
                    }`}
                  >
                    <div className="mb-2 flex w-full items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <span
                          className="h-4 w-4 rounded-full border border-black/20"
                          style={{ backgroundColor: preview.bg }}
                        />
                        <span
                          className="h-4 w-4 rounded-full border border-black/20"
                          style={{ backgroundColor: preview.accent }}
                        />
                        <span
                          className="h-4 w-4 rounded-full border border-black/20"
                          style={{ backgroundColor: preview.accent2 }}
                        />
                      </div>
                      {selected && <Check className="h-3.5 w-3.5 text-[var(--vb-accent-text)]" />}
                    </div>
                    <div className="text-xs font-semibold text-[var(--vb-text)]">
                      {preset.name}
                    </div>
                    <div className="mt-0.5 line-clamp-1 text-[11px] text-[var(--vb-muted)]">
                      {preset.tagline}
                    </div>
                  </button>
                );
              })}

              {/* Custom Theme Card */}
              <button
                type="button"
                data-testid="theme-preset-custom"
                aria-pressed={isCustom}
                onClick={() => onSelectPreset('custom')}
                className={`group flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                  isCustom
                    ? 'border-[var(--vb-accent)] bg-[var(--vb-accent-soft)]'
                    : 'border-[var(--vb-border)] bg-[var(--vb-elevated)] hover:border-[var(--vb-accent)]/60'
                }`}
              >
                <div className="mb-2 flex w-full items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <span
                      className="h-4 w-4 rounded-full border border-black/20"
                      style={{ backgroundColor: themeState.custom.surfaceTint }}
                    />
                    <span
                      className="h-4 w-4 rounded-full border border-black/20"
                      style={{ backgroundColor: themeState.custom.accent }}
                    />
                    <span
                      className="h-4 w-4 rounded-full border border-black/20"
                      style={{ backgroundColor: themeState.custom.accent2 }}
                    />
                  </div>
                  {isCustom ? (
                    <Check className="h-3.5 w-3.5 text-[var(--vb-accent-text)]" />
                  ) : (
                    <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--vb-muted)]" />
                  )}
                </div>
                <div className="text-xs font-semibold text-[var(--vb-text)]">Custom Theme</div>
                <div className="mt-0.5 line-clamp-1 text-[11px] text-[var(--vb-muted)]">
                  Pick your own colors
                </div>
              </button>
            </div>
          </div>

          {/* Custom Theme Studio */}
          <div className="space-y-4 rounded-xl border border-[var(--vb-border)] bg-[var(--vb-bg)] p-4">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-[var(--vb-text)]">
                Custom Theme Builder
              </div>
              {isCustom && (
                <span className="font-mono text-[11px] font-medium text-[var(--vb-accent-text)]">
                  Active
                </span>
              )}
            </div>

            {/* Quick Custom Swatches */}
            <div className="flex flex-wrap gap-1.5">
              {QUICK_CUSTOM_SWATCHES.map((sw) => (
                <button
                  key={sw.label}
                  type="button"
                  onClick={() =>
                    handleCustomColorChange({
                      accent: sw.accent,
                      accent2: sw.accent2,
                      surfaceTint: sw.surfaceTint,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--vb-text)] transition-colors hover:border-[var(--vb-accent)]"
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: sw.accent }}
                  />
                  <span>{sw.label}</span>
                </button>
              ))}
            </div>

            {/* Color Inputs */}
            <div className="grid grid-cols-3 gap-2.5">
              <label className="flex flex-col gap-1.5 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-surface)] p-2.5 text-[11px] font-medium text-[var(--vb-muted)]">
                <span>Primary Accent</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    data-testid="custom-accent-input"
                    value={themeState.custom.accent}
                    onChange={(e) => handleCustomColorChange({ accent: e.target.value })}
                    className="h-7 w-9 cursor-pointer rounded border border-[var(--vb-border)] bg-transparent p-0.5"
                  />
                  <span className="font-mono text-[10px] uppercase text-[var(--vb-text)]">
                    {themeState.custom.accent}
                  </span>
                </div>
              </label>

              <label className="flex flex-col gap-1.5 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-surface)] p-2.5 text-[11px] font-medium text-[var(--vb-muted)]">
                <span>Secondary</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    data-testid="custom-accent2-input"
                    value={themeState.custom.accent2}
                    onChange={(e) => handleCustomColorChange({ accent2: e.target.value })}
                    className="h-7 w-9 cursor-pointer rounded border border-[var(--vb-border)] bg-transparent p-0.5"
                  />
                  <span className="font-mono text-[10px] uppercase text-[var(--vb-text)]">
                    {themeState.custom.accent2}
                  </span>
                </div>
              </label>

              <label className="flex flex-col gap-1.5 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-surface)] p-2.5 text-[11px] font-medium text-[var(--vb-muted)]">
                <span>Surface Tint</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    data-testid="custom-surface-input"
                    value={themeState.custom.surfaceTint}
                    onChange={(e) => handleCustomColorChange({ surfaceTint: e.target.value })}
                    className="h-7 w-9 cursor-pointer rounded border border-[var(--vb-border)] bg-transparent p-0.5"
                  />
                  <span className="font-mono text-[10px] uppercase text-[var(--vb-text)]">
                    {themeState.custom.surfaceTint}
                  </span>
                </div>
              </label>
            </div>

            {/* Text Size & Corner Style */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 text-[11px] font-medium text-[var(--vb-muted)]">
                  Text Size
                </div>
                <div className="grid grid-cols-3 gap-1 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-surface)] p-1">
                  {(['compact', 'normal', 'large'] as FontScaleOption[]).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => onUpdateCustom({ fontScale: opt })}
                      className={`rounded-md py-1 text-[11px] font-medium capitalize transition-colors ${
                        themeState.custom.fontScale === opt
                          ? 'bg-[var(--vb-accent)] text-[var(--vb-accent-fg)]'
                          : 'text-[var(--vb-muted)] hover:text-[var(--vb-text)]'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-[11px] font-medium text-[var(--vb-muted)]">
                  Corner Style
                </div>
                <div className="grid grid-cols-3 gap-1 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-surface)] p-1">
                  {(['sharp', 'smooth', 'rounded'] as RadiusScaleOption[]).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => onUpdateCustom({ radiusScale: opt })}
                      className={`rounded-md py-1 text-[11px] font-medium capitalize transition-colors ${
                        themeState.custom.radiusScale === opt
                          ? 'bg-[var(--vb-accent)] text-[var(--vb-accent-fg)]'
                          : 'text-[var(--vb-muted)] hover:text-[var(--vb-text)]'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {isCustom &&
              (themeState.custom.accent !== DEFAULT_CUSTOM_THEME.accent ||
                themeState.custom.accent2 !== DEFAULT_CUSTOM_THEME.accent2 ||
                themeState.custom.surfaceTint !== DEFAULT_CUSTOM_THEME.surfaceTint) && (
                <button
                  type="button"
                  onClick={() => onUpdateCustom({ ...DEFAULT_CUSTOM_THEME })}
                  className="text-[11px] font-medium text-[var(--vb-accent-text)] underline underline-offset-4 hover:opacity-80"
                >
                  Restore default emerald custom colors
                </button>
              )}
          </div>
        </div>
      </div>
    </div>
  );
};
