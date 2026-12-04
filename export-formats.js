(function (global) {
    const ASE_FILE_VERSION = Object.freeze({ major: 1, minor: 0 });
    const EXPORT_MIME_TYPES = Object.freeze({
        ase: 'application/octet-stream',
        infinitePainter: 'application/octet-stream',
        css: 'text/css;charset=utf-8',
        png: 'image/png',
        configuration: 'application/json'
    });
    const CSS_EXPORT_FORMATS = new Set(['oklch', 'hex', 'both']);

    function assertObject(value, label) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
            throw new TypeError(`${label} must be an object.`);
        }
    }

    function assertExportRequest(options, label) {
        assertObject(options, `${label} options`);
        if (typeof options.paletteName !== 'string' || !options.paletteName.trim()) {
            throw new TypeError(`${label} paletteName must be a non-empty string.`);
        }
        if (!Array.isArray(options.palettes) || options.palettes.length === 0) {
            throw new TypeError(`${label} palettes must be a non-empty array.`);
        }
        for (let index = 0; index < options.palettes.length; index++) {
            if (!(index in options.palettes)) {
                throw new TypeError(`${label} palettes cannot contain empty entries.`);
            }
        }
        if (typeof options.generatePalette !== 'function') {
            throw new TypeError(`${label} generatePalette must be a function.`);
        }
        if (typeof options.colorToHex !== 'function') {
            throw new TypeError(`${label} colorToHex must be a function.`);
        }
    }

    function assertOklchPoint(point, label) {
        if (!point || typeof point !== 'object' || Array.isArray(point)) {
            throw new TypeError(`${label} must be an OKLCH point.`);
        }
        for (const key of ['l', 'c', 'h']) {
            if (typeof point[key] !== 'number' || !Number.isFinite(point[key])) {
                throw new TypeError(`${label}.${key} must be a finite number.`);
            }
        }
    }

    function getValidatedPalette(cfg, generatePalette, label) {
        if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) {
            throw new TypeError(`${label} configuration must be an object.`);
        }
        const palette = generatePalette(cfg);
        if (!Array.isArray(palette) || palette.length === 0) {
            throw new TypeError(`${label} must contain at least one color stop.`);
        }
        for (let index = 0; index < palette.length; index++) {
            assertOklchPoint(palette[index], `${label} stop ${index + 1}`);
        }
        return palette;
    }

    function getRgbBytes(hex, label) {
        if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) {
            throw new TypeError(`${label} must be a #RRGGBB color.`);
        }
        return [
            parseInt(hex.slice(1, 3), 16),
            parseInt(hex.slice(3, 5), 16),
            parseInt(hex.slice(5, 7), 16)
        ];
    }

    function getDisplayName(getDisplayNameFn, cfg, rowIndex, label) {
        if (typeof getDisplayNameFn !== 'function') {
            throw new TypeError(`${label} getDisplayName must be a function.`);
        }
        const name = getDisplayNameFn(cfg, rowIndex);
        if (typeof name !== 'string' || !name.trim()) {
            throw new TypeError(`${label} display names must be non-empty strings.`);
        }
        return name;
    }

    function assertAseVersion(version) {
        if (!version || typeof version !== 'object' || Array.isArray(version) ||
            version.major !== ASE_FILE_VERSION.major ||
            version.minor !== ASE_FILE_VERSION.minor ||
            Object.keys(version).some(key => key !== 'major' && key !== 'minor')) {
            throw new Error('Unsupported ASE file version; only version 1.0 is supported.');
        }
    }

    function encodeAseString(value) {
        const text = String(value).replace(/\0/g, '');
        if (text.length + 1 > 0xFFFF) {
            throw new RangeError('ASE names cannot exceed 65,534 UTF-16 code units.');
        }
        const bytes = new Uint8Array(2 + (text.length + 1) * 2);
        const view = new DataView(bytes.buffer);
        view.setUint16(0, text.length + 1, false);
        for (let i = 0; i < text.length; i++) {
            view.setUint16(2 + i * 2, text.charCodeAt(i), false);
        }
        return bytes;
    }

    function encodeAseChunk(type, payload) {
        const chunk = new Uint8Array(6 + payload.length);
        const view = new DataView(chunk.buffer);
        view.setUint16(0, type, false);
        view.setUint32(2, payload.length, false);
        chunk.set(payload, 6);
        return chunk;
    }

    function encodeAseFloat32(value) {
        const bytes = new Uint8Array(4);
        new DataView(bytes.buffer).setFloat32(0, value, false);
        return bytes;
    }

    function buildAseExportBytes(options = {}) {
        assertExportRequest(options, 'ASE export');
        const {
            paletteName, palettes, generatePalette, colorToHex, getDisplayName: getName, swatchType,
            version = ASE_FILE_VERSION
        } = options;
        assertAseVersion(version);
        const aseSwatchTypeCodes = { global: 0, spot: 1, normal: 2 };
        if (!Object.prototype.hasOwnProperty.call(aseSwatchTypeCodes, swatchType)) {
            throw new Error(`Unsupported ASE swatch type: ${swatchType}`);
        }
        const swatchTypeCode = aseSwatchTypeCodes[swatchType];

        const chunks = [];
        palettes.forEach((cfg, rowIndex) => {
            const paletteLabel = getDisplayName(getName, cfg, rowIndex, 'ASE export');
            const groupName = `${paletteName} - ${paletteLabel}`;
            const palette = getValidatedPalette(
                cfg,
                generatePalette,
                `ASE palette ${rowIndex + 1}`
            );
            const numberWidth = Math.max(2, String(palette.length).length);
            chunks.push(encodeAseChunk(0xC001, encodeAseString(groupName)));

            palette.forEach((color, i) => {
                const hex = colorToHex(color.l, color.c, color.h);
                const [redByte, greenByte, blueByte] = getRgbBytes(
                    hex,
                    `ASE palette ${rowIndex + 1} stop ${i + 1}`
                );
                const red = redByte / 255;
                const green = greenByte / 255;
                const blue = blueByte / 255;
                const name = `${paletteName} - ${paletteLabel} - ${String(i + 1).padStart(numberWidth, '0')}`;
                const payload = new Uint8Array([
                    ...encodeAseString(name),
                    0x52, 0x47, 0x42, 0x20,
                    ...encodeAseFloat32(red),
                    ...encodeAseFloat32(green),
                    ...encodeAseFloat32(blue),
                    (swatchTypeCode >> 8) & 0xFF,
                    swatchTypeCode & 0xFF
                ]);
                chunks.push(encodeAseChunk(0x0001, payload));
            });

            chunks.push(encodeAseChunk(0xC002, new Uint8Array(0)));
        });

        const file = new Uint8Array(12 + chunks.reduce((total, chunk) => total + chunk.length, 0));
        file.set([0x41, 0x53, 0x45, 0x46], 0);
        const headerView = new DataView(file.buffer);
        headerView.setUint16(4, version.major, false);
        headerView.setUint16(6, version.minor, false);
        headerView.setUint32(8, chunks.length, false);

        let offset = 12;
        chunks.forEach(chunk => {
            file.set(chunk, offset);
            offset += chunk.length;
        });
        return file;
    }

    function createInfinitePainterPayload(options = {}) {
        assertExportRequest(options, 'Infinite Painter export');
        const { paletteName, palettes, generatePalette, colorToHex } = options;
        const colors = [];
        palettes.forEach((cfg, rowIndex) => {
            getValidatedPalette(
                cfg,
                generatePalette,
                `Infinite Painter palette ${rowIndex + 1}`
            ).forEach((color, stopIndex) => {
                const hex = colorToHex(color.l, color.c, color.h);
                const [red, green, blue] = getRgbBytes(
                    hex,
                    `Infinite Painter palette ${rowIndex + 1} stop ${stopIndex + 1}`
                );
                colors.push(((0xFF << 24) | (red << 16) | (green << 8) | blue) >> 0);
            });
        });
        return { name: paletteName, colors };
    }

    function sanitizeCssIdentifier(raw) {
        if (raw === null || raw === undefined) raw = '';
        if (typeof raw !== 'string') {
            throw new TypeError('CSS identifier must be a string.');
        }
        return raw
            .trim()
            .replace(/^--+/, '')
            .toLowerCase()
            .replace(/[^a-z0-9_-]+/g, '-')
            .replace(/^-+|-+$/g, '');
    }

    function sanitizeCssVarPrefix(raw) {
        return sanitizeCssIdentifier(raw) || 'palette';
    }

    function formatCssOklch(point, huePreservingGamut, resolveSrgbGamutColor) {
        assertOklchPoint(point, 'CSS OKLCH value');
        let resolved = point;
        if (huePreservingGamut) {
            if (typeof resolveSrgbGamutColor !== 'function') {
                throw new TypeError('CSS gamut resolver must be a function.');
            }
            resolved = resolveSrgbGamutColor(point.l, point.c, point.h);
            assertOklchPoint(resolved, 'Resolved CSS OKLCH value');
        }
        const l = Number(Math.max(0, Math.min(1, resolved.l)).toFixed(4));
        const c = Number(Math.max(0, resolved.c).toFixed(4));
        const normalizedHue = ((resolved.h % 360) + 360) % 360;
        const h = Number((normalizedHue >= 359.995 ? 0 : normalizedHue).toFixed(2));
        return `oklch(${l} ${c} ${h})`;
    }

    function buildCssVariablesOutput(options = {}) {
        assertExportRequest(options, 'CSS export');
        const {
            format,
            paletteName,
            palettes,
            generatePalette,
            colorToHex,
            formatOklch,
            getDisplayName: getName
        } = options;
        if (!CSS_EXPORT_FORMATS.has(format)) {
            throw new Error(`Unsupported CSS export format: ${format}`);
        }
        if (typeof formatOklch !== 'function') {
            throw new TypeError('CSS export formatOklch must be a function.');
        }
        if (typeof getName !== 'function') {
            throw new TypeError('CSS export getDisplayName must be a function.');
        }
        const prefix = sanitizeCssVarPrefix(paletteName);
        const multiPalette = palettes.length > 1;
        const usedPaletteSlugs = new Set();
        const lines = [':root {'];
        let totalVars = 0;

        palettes.forEach((cfg, rowIndex) => {
            const palette = getValidatedPalette(
                cfg,
                generatePalette,
                `CSS palette ${rowIndex + 1}`
            );
            if (rowIndex > 0) lines.push('');
            lines.push(`  /* ${getDisplayName(getName, cfg, rowIndex, 'CSS export')} (${palette.length} stops) */`);

            const rawSlug = sanitizeCssIdentifier(cfg.name);
            let paletteSegment = '';
            if (rawSlug) {
                paletteSegment = rawSlug;
                if (usedPaletteSlugs.has(paletteSegment)) {
                    paletteSegment = `${rawSlug}-${rowIndex + 1}`;
                }
                usedPaletteSlugs.add(paletteSegment);
            } else if (multiPalette) {
                paletteSegment = String(rowIndex + 1);
            }

            const numberWidth = String(palette.length).length;
            palette.forEach((point, index) => {
                const number = String(index + 1).padStart(numberWidth, '0');
                const baseName = paletteSegment
                    ? `--${prefix}--${paletteSegment}--${number}`
                    : `--${prefix}--${number}`;
                let role = '';
                if (index === 0) role = ' /* Start */';
                else if (index === palette.length - 1) role = ' /* End */';
                else if (point === cfg.mid) role = ' /* Middle */';

                if (format === 'oklch') {
                    const value = formatOklch(point);
                    if (typeof value !== 'string' || !value.trim()) {
                        throw new TypeError('CSS export formatOklch must return a non-empty string.');
                    }
                    lines.push(`  ${baseName}: ${value};${role}`);
                    totalVars += 1;
                } else if (format === 'hex') {
                    const hex = colorToHex(point.l, point.c, point.h);
                    getRgbBytes(hex, `CSS palette ${rowIndex + 1} stop ${index + 1}`);
                    lines.push(`  ${baseName}: ${hex};${role}`);
                    totalVars += 1;
                } else {
                    const value = formatOklch(point);
                    if (typeof value !== 'string' || !value.trim()) {
                        throw new TypeError('CSS export formatOklch must return a non-empty string.');
                    }
                    const hex = colorToHex(point.l, point.c, point.h);
                    getRgbBytes(hex, `CSS palette ${rowIndex + 1} stop ${index + 1}`);
                    lines.push(`  ${baseName}: ${value};${role}`);
                    lines.push(`  ${baseName}-hex: ${hex};`);
                    totalVars += 2;
                }
            });
        });

        lines.push('}');
        return { cssText: lines.join('\n'), totalVars, prefix };
    }

    function getSwatchCardDimensions(paletteRows) {
        if (!Array.isArray(paletteRows) || paletteRows.length === 0) {
            throw new TypeError('PNG export palettes must be non-empty rows of colors.');
        }
        let maxSwatches = 0;
        for (let index = 0; index < paletteRows.length; index++) {
            const palette = paletteRows[index];
            if (!(index in paletteRows) || !Array.isArray(palette) || palette.length === 0) {
                throw new TypeError('PNG export palettes must be non-empty rows of colors.');
            }
            maxSwatches = Math.max(maxSwatches, palette.length);
        }
        const swatchSize = 24;
        const horizontalGap = 4;
        const verticalGap = 8;
        const padding = 8;
        return {
            width: padding * 2 + maxSwatches * swatchSize + Math.max(0, maxSwatches - 1) * horizontalGap,
            height: padding * 2 + paletteRows.length * swatchSize + Math.max(0, paletteRows.length - 1) * verticalGap,
            swatchSize,
            horizontalGap,
            verticalGap,
            padding
        };
    }

    function createSwatchCardDrawPlan(paletteRows, colorToHex) {
        if (typeof colorToHex !== 'function') {
            throw new TypeError('PNG export colorToHex must be a function.');
        }
        const dimensions = getSwatchCardDimensions(paletteRows);
        const swatches = [];
        for (let rowIndex = 0; rowIndex < paletteRows.length; rowIndex++) {
            const palette = paletteRows[rowIndex];
            for (let stopIndex = 0; stopIndex < palette.length; stopIndex++) {
                const point = palette[stopIndex];
                assertOklchPoint(point, `PNG palette ${rowIndex + 1} stop ${stopIndex + 1}`);
                const hex = colorToHex(point.l, point.c, point.h);
                getRgbBytes(hex, `PNG palette ${rowIndex + 1} stop ${stopIndex + 1}`);
                swatches.push({
                    hex,
                    x: dimensions.padding + stopIndex * (dimensions.swatchSize + dimensions.horizontalGap),
                    y: dimensions.padding + rowIndex * (dimensions.swatchSize + dimensions.verticalGap),
                    width: dimensions.swatchSize,
                    height: dimensions.swatchSize
                });
            }
        }
        return { ...dimensions, swatches };
    }

    global.PaletteExports = {
        ASE_FILE_VERSION,
        EXPORT_MIME_TYPES,
        encodeAseString,
        buildAseExportBytes,
        createInfinitePainterPayload,
        sanitizeCssIdentifier,
        sanitizeCssVarPrefix,
        formatCssOklch,
        buildCssVariablesOutput,
        getSwatchCardDimensions,
        createSwatchCardDrawPlan
    };
})(globalThis);
