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

test('Pure Black preset is default and provides pure #000000 Dark and clean Bright palettes', () => {
  const pureBlack = THEME_PRESETS.find((p) => p.id === 'pure-black');
  assert.ok(pureBlack);
  assert.equal(DEFAULT_THEME_STATE.preset, 'pure-black');
  assert.equal(DEFAULT_THEME_STATE.mode, 'dark');

  const darkPalette = resolveThemePalette({ ...DEFAULT_THEME_STATE, mode: 'dark', preset: 'pure-black' });
  const lightPalette = resolveThemePalette({ ...DEFAULT_THEME_STATE, mode: 'light', preset: 'pure-black' });

  assert.equal(darkPalette.bg, '#000000');
  assert.equal(lightPalette.bg, '#ffffff');
  assert.notEqual(darkPalette.text, lightPalette.text);
  assert.match(darkPalette.accent, /^#[0-9a-f]{6}$/);
  assert.match(lightPalette.accent, /^#[0-9a-f]{6}$/);
});

test('Custom theme derives valid hex tokens in both Dark and Bright modes', () => {
  const darkCustom = buildCustomPalette(
    { ...DEFAULT_CUSTOM_THEME, accent: '#2563eb', accent2: '#38bdf8', surfaceTint: '#000000' },
    'dark'
  );
  const brightCustom = buildCustomPalette(
    { ...DEFAULT_CUSTOM_THEME, accent: '#2563eb', accent2: '#38bdf8', surfaceTint: '#000000' },
    'light'
  );

  assert.equal(darkCustom.accent, '#2563eb');
  assert.equal(darkCustom.bg, '#000000');
  assert.equal(brightCustom.surface, '#f9f9fa');
  assert.match(brightCustom.bg, /^#[0-9a-f]{6}$/);
  assert.equal(normalizeHex('#0f0'), '#00ff00');
  assert.equal(normalizeHex('invalid', '#2563eb'), '#2563eb');
});
