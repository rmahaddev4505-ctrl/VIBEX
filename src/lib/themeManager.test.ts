import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CUSTOM_THEME,
  DEFAULT_THEME_STATE,
  THEME_PRESETS,
  buildCustomPalette,
  normalizeHex,
  resolveThemePalette,
} from './themeManager';

test('Dark Green preset is available and provides distinct Dark and Bright mode palettes', () => {
  const darkGreen = THEME_PRESETS.find((p) => p.id === 'dark-green');
  assert.ok(darkGreen);
  assert.equal(DEFAULT_THEME_STATE.preset, 'dark-green');

  const darkPalette = resolveThemePalette({ ...DEFAULT_THEME_STATE, mode: 'dark', preset: 'dark-green' });
  const lightPalette = resolveThemePalette({ ...DEFAULT_THEME_STATE, mode: 'light', preset: 'dark-green' });

  assert.notEqual(darkPalette.bg, lightPalette.bg);
  assert.notEqual(darkPalette.text, lightPalette.text);
  assert.match(darkPalette.accent, /^#[0-9a-f]{6}$/);
  assert.match(lightPalette.accent, /^#[0-9a-f]{6}$/);
});

test('Custom theme derives valid hex tokens in both Dark and Bright modes', () => {
  const darkCustom = buildCustomPalette(
    { ...DEFAULT_CUSTOM_THEME, accent: '#00a86b', accent2: '#0ea5e9', surfaceTint: '#062016' },
    'dark'
  );
  const brightCustom = buildCustomPalette(
    { ...DEFAULT_CUSTOM_THEME, accent: '#00a86b', accent2: '#0ea5e9', surfaceTint: '#062016' },
    'light'
  );

  assert.equal(darkCustom.accent, '#00a86b');
  assert.equal(brightCustom.surface, '#ffffff');
  assert.match(brightCustom.bg, /^#[0-9a-f]{6}$/);
  assert.equal(normalizeHex('#0f0'), '#00ff00');
  assert.equal(normalizeHex('invalid', '#10b981'), '#10b981');
});
