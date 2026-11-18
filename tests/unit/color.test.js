import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hexToRgb, rgbToHsl, hslToHex, relativeLuminance, contrastRatio, mixHex, rgbToOklab, oklabToRgb } from '../../src/core/color.js';

test('color conversions reproduce primary colors, neutral tones and mixed RGB samples', () => {
  for (const color of ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#808080', '#000000', '#ffffff', '#b2ccc1', '#12a4ef']) {
    const { r, g, b } = hexToRgb(color), { h, s, l } = rgbToHsl(r, g, b);
    assert.equal(hslToHex(h, s, l), color);
  }
  assert.deepEqual(hexToRgb('#AbC'), { r: 170, g: 187, b: 204 });
  for (const value of ['#gggggg', '#abcd', 'red', null]) assert.throws(() => hexToRgb(value), TypeError);
});

test('WCAG sRGB luminance and contrast match independently known reference values', () => {
  assert.equal(relativeLuminance('#000000'), 0);
  assert.equal(relativeLuminance('#ffffff'), 1);
  assert.equal(relativeLuminance('#ff0000'), 0.2126);
  assert.equal(relativeLuminance('#00ff00'), 0.7152);
  assert.equal(relativeLuminance('#0000ff'), 0.0722);
  assert.equal(contrastRatio('#000000', '#ffffff'), 21);
  assert.equal(contrastRatio('#abcdef', '#abcdef'), 1);
  assert.ok(Math.abs(contrastRatio('#777777', '#ffffff') - 4.478089453577214) < 1e-12);
  assert.equal(contrastRatio('#ffffff', '#777777'), contrastRatio('#777777', '#ffffff'));
});

test('Oklab color conversions round-trip and mixHex produces perceptually smooth transitions', () => {
  for (const hex of ['#ff0000', '#00ff00', '#0000ff', '#ffffff', '#000000', '#b2ccc1']) {
    const { r, g, b } = hexToRgb(hex);
    const { L, a, b: bLab } = rgbToOklab(r, g, b);
    const back = oklabToRgb(L, a, bLab);
    assert.ok(Math.abs(back.r - r) <= 1, `r mismatch for ${hex}`);
    assert.ok(Math.abs(back.g - g) <= 1, `g mismatch for ${hex}`);
    assert.ok(Math.abs(back.b - b) <= 1, `b mismatch for ${hex}`);
  }
  // Boundary tests
  assert.equal(mixHex('#b2ccc1', '#e7f2ed', 0), '#b2ccc1');
  assert.equal(mixHex('#b2ccc1', '#e7f2ed', -0.5), '#b2ccc1');
  assert.equal(mixHex('#b2ccc1', '#e7f2ed', 1), '#e7f2ed');
  assert.equal(mixHex('#b2ccc1', '#e7f2ed', 1.5), '#e7f2ed');
  assert.equal(mixHex('#abc', '#def', 0), '#aabbcc');
  assert.equal(mixHex('#b2ccc1', '#b2ccc1', 0.5), '#b2ccc1');
  assert.equal(mixHex('#b2ccc1', '#e7f2ed', NaN), '#b2ccc1');
  assert.equal(mixHex('#b2ccc1', '#e7f2ed', Infinity), '#e7f2ed');

  // Blue and yellow blend in Oklab avoids the desaturated sRGB gray dip (#808080)
  const midpoint = mixHex('#0000ff', '#ffff00', 0.5);
  const { r, g, b } = hexToRgb(midpoint);
  const { s, l } = rgbToHsl(r, g, b);
  assert.ok(s > 10, 'Oklab blend maintains chroma across complementary hues');
  assert.notEqual(midpoint, '#808080');
});
