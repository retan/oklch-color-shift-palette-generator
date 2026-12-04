(function (global) {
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

    function buildAseExportBytes({ paletteName, palettes, generatePalette, colorToHex, getDisplayName, swatchType }) {
        const aseSwatchTypeCodes = { global: 0, spot: 1, normal: 2 };
        const swatchTypeCode = aseSwatchTypeCodes[swatchType];
        if (swatchTypeCode === undefined) {
            throw new Error(`Unsupported ASE swatch type: ${swatchType}`);
        }

        const chunks = [];
        palettes.forEach((cfg, rowIndex) => {
            const paletteLabel = getDisplayName(cfg, rowIndex);
            const groupName = `${paletteName} - ${paletteLabel}`;
            const palette = generatePalette(cfg);
            const numberWidth = Math.max(2, String(palette.length).length);
            chunks.push(encodeAseChunk(0xC001, encodeAseString(groupName)));

            palette.forEach((color, i) => {
                const hex = colorToHex(color.l, color.c, color.h);
                const red = parseInt(hex.slice(1, 3), 16) / 255;
                const green = parseInt(hex.slice(3, 5), 16) / 255;
                const blue = parseInt(hex.slice(5, 7), 16) / 255;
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
        headerView.setUint16(4, 1, false);
        headerView.setUint16(6, 0, false);
        headerView.setUint32(8, chunks.length, false);

        let offset = 12;
        chunks.forEach(chunk => {
            file.set(chunk, offset);
            offset += chunk.length;
        });
        return file;
    }

    function createInfinitePainterPayload({ paletteName, palettes, generatePalette, colorToHex }) {
        const colors = [];
        palettes.forEach(cfg => {
            generatePalette(cfg).forEach(color => {
                const hex = colorToHex(color.l, color.c, color.h);
                const red = parseInt(hex.substring(1, 3), 16);
                const green = parseInt(hex.substring(3, 5), 16);
                const blue = parseInt(hex.substring(5, 7), 16);
                colors.push(((0xFF << 24) | (red << 16) | (green << 8) | blue) >> 0);
            });
        });
        return { name: paletteName, colors };
    }

    function sanitizeCssIdentifier(raw) {
        return (raw || '')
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
        const resolved = huePreservingGamut
            ? resolveSrgbGamutColor(point.l, point.c, point.h)
            : point;
        const l = Number(Math.max(0, Math.min(1, resolved.l)).toFixed(4));
        const c = Number(Math.max(0, resolved.c).toFixed(4));
        const normalizedHue = ((resolved.h % 360) + 360) % 360;
        const h = Number((normalizedHue >= 359.995 ? 0 : normalizedHue).toFixed(2));
        return `oklch(${l} ${c} ${h})`;
    }

    function buildCssVariablesOutput({
        format,
        paletteName,
        palettes,
        generatePalette,
        colorToHex,
        formatOklch,
        getDisplayName
    }) {
        const prefix = sanitizeCssVarPrefix(paletteName);
        const multiPalette = palettes.length > 1;
        const usedPaletteSlugs = new Set();
        const lines = [':root {'];
        let totalVars = 0;

        palettes.forEach((cfg, rowIndex) => {
            const palette = generatePalette(cfg);
            if (rowIndex > 0) lines.push('');
            lines.push(`  /* ${getDisplayName(cfg, rowIndex)} (${palette.length} stops) */`);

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
                    lines.push(`  ${baseName}: ${formatOklch(point)};${role}`);
                    totalVars += 1;
                } else if (format === 'hex') {
                    lines.push(`  ${baseName}: ${colorToHex(point.l, point.c, point.h)};${role}`);
                    totalVars += 1;
                } else {
                    lines.push(`  ${baseName}: ${formatOklch(point)};${role}`);
                    lines.push(`  ${baseName}-hex: ${colorToHex(point.l, point.c, point.h)};`);
                    totalVars += 2;
                }
            });
        });

        lines.push('}');
        return { cssText: lines.join('\n'), totalVars, prefix };
    }

    function getSwatchCardDimensions(paletteRows) {
        const swatchSize = 24;
        const horizontalGap = 4;
        const verticalGap = 8;
        const padding = 8;
        const maxSwatches = Math.max(0, ...paletteRows.map(palette => palette.length));
        return {
            width: padding * 2 + maxSwatches * swatchSize + Math.max(0, maxSwatches - 1) * horizontalGap,
            height: padding * 2 + paletteRows.length * swatchSize + Math.max(0, paletteRows.length - 1) * verticalGap,
            swatchSize,
            horizontalGap,
            verticalGap,
            padding
        };
    }

    global.PaletteExports = {
        encodeAseString,
        buildAseExportBytes,
        createInfinitePainterPayload,
        sanitizeCssIdentifier,
        sanitizeCssVarPrefix,
        formatCssOklch,
        buildCssVariablesOutput,
        getSwatchCardDimensions
    };
})(globalThis);
