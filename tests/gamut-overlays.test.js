const test = require('node:test');
const assert = require('node:assert/strict');
require('../color-math.js');
require('../gamut-overlays.js');

const math = globalThis.ColorMath;
const overlays = globalThis.GamutOverlays;

test('LC gamut classification transitions at the sRGB boundary', () => {
    const hue = 320 * Math.PI / 180;
    const inGamut = math.oklab_to_linear_srgb(0.6, 0.08 * Math.cos(hue), 0.08 * Math.sin(hue));
    const outOfGamut = math.oklab_to_linear_srgb(0.6, 0.35 * Math.cos(hue), 0.35 * Math.sin(hue));
    assert.equal(overlays.isInSrgbGamut(inGamut), true);
    assert.equal(overlays.isInSrgbGamut(outOfGamut), false);
});

test('HC overlay checks the supplied custom lightness rather than only the base wheel', () => {
    const chroma = 0.1;
    const hue = 170 * Math.PI / 180;
    const a = chroma * Math.cos(hue);
    const b = chroma * Math.sin(hue);
    const baseState = overlays.isInSrgbGamut(math.oklab_to_linear_srgb(0.5, a, b)) ? 1 : 0;
    const atCustomLightness = overlays.isHCPointInGamut(true, 0.72, a, b, baseState);
    const atBaseLightness = overlays.isHCPointInGamut(true, 0.5, a, b, baseState);

    assert.equal(baseState, 0);
    assert.equal(atCustomLightness, true);
    assert.equal(atBaseLightness, false);
    assert.equal(overlays.isHCPointInGamut(false, 0.72, a, b, baseState), true);
});

test('LC overlay changes from the full edge color to shaded edge pixels', () => {
    const inGamutPixel = new Uint8ClampedArray(4);
    const outOfGamutPixel = new Uint8ClampedArray(4);
    const rawLinearRgb = { r: 0.2, g: 0.3, b: 0.4 };
    overlays.writeLCPixel(inGamutPixel, 0, rawLinearRgb, true, false, 0, 0, 0, 220, 160, 80);
    overlays.writeLCPixel(outOfGamutPixel, 0, rawLinearRgb, false, false, 0, 0, 0, 220, 160, 80);

    const expectedInGamutPixel = new Uint8ClampedArray([
        overlays.toSrgbByte(rawLinearRgb.r),
        overlays.toSrgbByte(rawLinearRgb.g),
        overlays.toSrgbByte(rawLinearRgb.b),
        70
    ]);
    assert.deepEqual(Array.from(inGamutPixel), Array.from(expectedInGamutPixel));
    assert.deepEqual(Array.from(outOfGamutPixel), [47, 34, 17, 163]);
});

test('LC grayscale keeps the gamut mask while rendering lightness-only color', () => {
    const gray = overlays.toSrgbByte(math.oklab_to_linear_srgb(0.55, 0, 0).r);
    const grayByte = new Uint8ClampedArray([gray])[0];
    const shadedGray = Math.round(gray * 70 / 325);
    const grayPixel = new Uint8ClampedArray(4);
    overlays.writeLCPixel(grayPixel, 0, { r: -0.5, g: 0.2, b: 0.3 }, false, true, gray, gray, gray, 255, 0, 0);
    assert.deepEqual(Array.from(grayPixel), [shadedGray, shadedGray, shadedGray, 163]);

    const inGamutPixel = new Uint8ClampedArray(4);
    overlays.writeLCPixel(inGamutPixel, 0, { r: 0.2, g: 0.2, b: 0.2 }, true, true, gray, gray, gray, 255, 0, 0);
    assert.deepEqual(Array.from(inGamutPixel), [grayByte, grayByte, grayByte, 70]);
});

test('HC overlay transitions between clear and shaded pixels at out-of-gamut coordinates', () => {
    const clearPixel = new Uint8ClampedArray(4);
    const shadedPixel = new Uint8ClampedArray(4);
    overlays.writeOverlayPixel(clearPixel, 0, 200, 150, 100, true);
    overlays.writeOverlayPixel(shadedPixel, 0, 200, 150, 100, false);

    assert.deepEqual(Array.from(clearPixel), [200, 150, 100, 70]);
    assert.deepEqual(Array.from(shadedPixel), [43, 32, 22, 163]);
});
