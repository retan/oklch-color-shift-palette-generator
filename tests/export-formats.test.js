const test = require('node:test');
const assert = require('node:assert/strict');
require('../color-math.js');
require('../app-state.js');
require('../export-formats.js');

const exportsApi = globalThis.PaletteExports;
const stateTools = globalThis.AppState;

function createPalette(name = 'Cool Blue') {
    const config = stateTools.createDefaultPaletteConfig();
    config.name = name;
    config.steps = 3;
    return config;
}

function generatePalette(config) {
    return [config.start, config.mid, config.end];
}

function colorToHex(l) {
    if (l < 0.4) return '#112233';
    if (l < 0.8) return '#445566';
    return '#778899';
}

function decodeAseString(bytes, offset = 0) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const codeUnits = view.getUint16(offset, false);
    let value = '';
    for (let i = 0; i < codeUnits - 1; i++) {
        value += String.fromCharCode(view.getUint16(offset + 2 + i * 2, false));
    }
    return { value, nextOffset: offset + 2 + codeUnits * 2 };
}

function parseAse(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const chunks = [];
    for (let offset = 12; offset < bytes.length;) {
        const type = view.getUint16(offset, false);
        const length = view.getUint32(offset + 2, false);
        chunks.push({ type, payload: bytes.subarray(offset + 6, offset + 6 + length) });
        offset += 6 + length;
    }
    return { view, chunks };
}

test('ASE export writes a valid header, group boundaries, RGB swatches, and swatch type', () => {
    const bytes = exportsApi.buildAseExportBytes({
        paletteName: 'Sample',
        palettes: [createPalette()],
        generatePalette,
        colorToHex,
        getDisplayName: stateTools.getPaletteDisplayName,
        swatchType: 'spot'
    });
    const { view, chunks } = parseAse(bytes);
    assert.equal(new TextDecoder().decode(bytes.subarray(0, 4)), 'ASEF');
    assert.equal(view.getUint16(4, false), 1);
    assert.equal(view.getUint16(6, false), 0);
    assert.equal(view.getUint32(8, false), 5);
    assert.deepEqual(chunks.map(chunk => chunk.type), [0xC001, 1, 1, 1, 0xC002]);
    assert.equal(decodeAseString(chunks[0].payload).value, 'Sample - Cool Blue');

    const swatch = chunks[1].payload;
    const { nextOffset } = decodeAseString(swatch);
    assert.equal(new TextDecoder().decode(swatch.subarray(nextOffset, nextOffset + 4)), 'RGB ');
    assert.equal(new DataView(swatch.buffer, swatch.byteOffset, swatch.byteLength).getUint16(swatch.length - 2, false), 1);
    assert.throws(() => exportsApi.buildAseExportBytes({
        paletteName: 'Sample', palettes: [], generatePalette, colorToHex,
        getDisplayName: stateTools.getPaletteDisplayName, swatchType: 'invalid'
    }), /Unsupported ASE swatch type/);
});

test('ASE strings preserve Unicode and reject oversized names', () => {
    const encoded = exportsApi.encodeAseString('海 blue');
    assert.equal(decodeAseString(encoded).value, '海 blue');
    assert.throws(() => exportsApi.encodeAseString('x'.repeat(65535)), RangeError);
});

test('Infinite Painter payload contains a name and signed ARGB values for every swatch', () => {
    const payload = exportsApi.createInfinitePainterPayload({
        paletteName: 'Painter',
        palettes: [createPalette()],
        generatePalette,
        colorToHex: () => '#112233'
    });
    assert.equal(payload.name, 'Painter');
    assert.equal(payload.colors.length, 3);
    assert.equal(payload.colors[0] >>> 0, 0xFF112233);
});

test('CSS export sanitizes names, disambiguates duplicates, and emits both formats', () => {
    const palettes = [
        createPalette('Cool Blue'),
        createPalette('Cool Blue'),
        createPalette('Cool Blue-2')
    ];
    const output = exportsApi.buildCssVariablesOutput({
        format: 'both',
        paletteName: '  My Palette! ',
        palettes,
        generatePalette,
        colorToHex,
        formatOklch: point => `oklch(${point.l})`,
        getDisplayName: stateTools.getPaletteDisplayName
    });
    assert.equal(output.prefix, 'my-palette');
    assert.equal(output.totalVars, 18);
    assert.match(output.cssText, /--my-palette--cool-blue--1:/);
    assert.match(output.cssText, /--my-palette--cool-blue-2--1:/);
    assert.match(output.cssText, /--my-palette--cool-blue-2-3--1:/);
    assert.match(output.cssText, /--my-palette--cool-blue--2-hex: #445566;/);
    assert.match(output.cssText, /\/\* Middle \*\//);
    assert.equal(exportsApi.sanitizeCssVarPrefix(' !!! '), 'palette');
});

test('CSS OKLCH formatter normalizes hue and applies gamut mapping only when enabled', () => {
    const point = { l: 1.2, c: 0.3, h: 360 };
    const mapper = (l, c, h) => ({ l: 0.5, c: 0.1, h });
    assert.equal(exportsApi.formatCssOklch(point, false, mapper), 'oklch(1 0.3 0)');
    assert.equal(exportsApi.formatCssOklch(point, true, mapper), 'oklch(0.5 0.1 0)');
});

test('PNG swatch card dimensions match the palette row and stop counts', () => {
    assert.deepEqual(exportsApi.getSwatchCardDimensions([[1, 2, 3, 4, 5], [1, 2, 3]]), {
        width: 152,
        height: 72,
        swatchSize: 24,
        horizontalGap: 4,
        verticalGap: 8,
        padding: 8
    });
});
