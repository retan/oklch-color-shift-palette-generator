const test = require('node:test');
const assert = require('node:assert/strict');
require('../color-math.js');

const math = globalThis.ColorMath;

function createPalette(steps = 5) {
    return {
        start: { l: 0.2, c: 0.12, h: 260 },
        mid: { l: 0.6, c: 0.35, h: 320 },
        end: { l: 0.95, c: 0.08, h: 50 },
        handles: {
            start_out: { l: 0.35, c: 0.2, h: 290 },
            m_in: { l: 0.45, c: 0.3, h: 300 },
            m_out: { l: 0.75, c: 0.4, h: 340 },
            end_in: { l: 0.8, c: 0.2, h: 10 }
        },
        steps
    };
}

test('OKLab/OKLCH conversions round-trip representative hues including the wrap boundary', () => {
    for (const point of [
        { l: 0.18, c: 0.12, h: 0 },
        { l: 0.5, c: 0.2, h: 359.9 },
        { l: 0.82, c: 0.08, h: 240 }
    ]) {
        const lab = math.oklch_to_oklab(point.l, point.c, point.h);
        const roundTrip = math.oklab_to_oklch(lab.L, lab.a, lab.b);
        assert.ok(Math.abs(roundTrip.l - point.l) < 1e-12);
        assert.ok(Math.abs(roundTrip.c - point.c) < 1e-12);
        assert.ok(Math.abs(math.shortAngleDist(point.h, roundTrip.h)) < 1e-9);
    }
});

test('hex conversion round-trips common sRGB colors', () => {
    for (const hex of ['#336699', '#c04080', '#eeeeee']) {
        const { l, c, h } = math.hex_to_oklch(hex);
        assert.equal(math.oklch_to_hex(l, c, h, false), hex);
    }
});

test('hue distance takes the shortest path across zero degrees', () => {
    assert.equal(math.shortAngleDist(359, 1), 2);
    assert.equal(math.shortAngleDist(1, 359), -2);
    assert.equal(math.shortAngleDist(10, 190), 180);
});

test('gamut mapping handles black and white boundaries and clamps out-of-gamut chroma', () => {
    assert.deepEqual(math.resolveSrgbGamutColor(0, 0.4, 30).lin, { r: 0, g: 0, b: 0 });
    assert.deepEqual(math.resolveSrgbGamutColor(1, 0.4, 30).lin, { r: 1, g: 1, b: 1 });
    const mapped = math.resolveSrgbGamutColor(0.6, 0.4, 320);
    assert.equal(mapped.l, 0.6);
    assert.equal(mapped.h, 320);
    assert.ok(mapped.c < 0.4);
    for (const channel of Object.values(mapped.lin)) {
        assert.ok(channel >= 0 && channel <= 1);
    }
});

test('grayscale preview neutralizes chroma but preserves the normal color preview', () => {
    const normal = math.getPreviewHex(0.55, 0.3, 137, false, false);
    const grayscale = math.getPreviewHex(0.55, 0.3, 137, true, false);
    assert.notEqual(grayscale, normal);
    assert.equal(grayscale, math.getPreviewHex(0.55, 0, 0, false, true));
});

test('curve sampling produces bounded chroma and includes both segment endpoints', () => {
    const curve = math.buildCurveData(t => ({ l: t, c: t, h: t * 360 }));
    assert.equal(curve.pts.length, 101);
    assert.equal(curve.pts[0].t, 0);
    assert.equal(curve.pts.at(-1).t, 1);
    assert.equal(curve.pts.at(-1).c, math.MAX_C);
    assert.ok(curve.totalLen > 0);
});

test('tonal stop fractions halve each end interval', () => {
    assert.deepEqual(math.getTargetStopFractions(6, false), [0, 0.2, 0.4, 0.6, 0.8, 1]);
    assert.deepEqual(math.getTargetStopFractions(6, true), [0, 0.125, 0.375, 0.625, 0.875, 1]);
});

test('palette generation respects supported stop counts and keeps the middle stop exact', () => {
    for (const steps of [3, 5, 32]) {
        const config = createPalette(steps);
        const palette = math.generatePalette(config, false);
        assert.equal(palette.length, steps);
        assert.equal(palette[0], config.start);
        assert.equal(palette.at(-1), config.end);
        assert.ok(palette.slice(1, -1).includes(config.mid));
    }
});

test('tonal mode changes interior distribution without moving endpoint or middle stop', () => {
    const config = createPalette(6);
    const even = math.generatePalette(config, false);
    const tonal = math.generatePalette(config, true);
    assert.notDeepEqual(tonal, even);
    assert.equal(tonal[0], config.start);
    assert.equal(tonal.at(-1), config.end);
    assert.ok(tonal.slice(1, -1).includes(config.mid));
});
