(function (global) {
    const colorMath = global.ColorMath;
    const OUT_OF_GAMUT_SCALE = 70 / 325;

    function isInSrgbGamut(linearRgb, epsilon = 1e-6) {
        return (
            linearRgb.r >= -epsilon && linearRgb.r <= 1 + epsilon &&
            linearRgb.g >= -epsilon && linearRgb.g <= 1 + epsilon &&
            linearRgb.b >= -epsilon && linearRgb.b <= 1 + epsilon
        );
    }

    function isHCPointInGamut(gamutMapping, lightness, a, b, baseState, epsilon = 1e-6) {
        if (!gamutMapping) return true;
        if (lightness !== 0.5) {
            return isInSrgbGamut(colorMath.oklab_to_linear_srgb(lightness, a, b), epsilon);
        }
        return baseState === 1;
    }

    function toSrgbByte(linear) {
        const clampedLinear = Math.max(0, Math.min(1, linear));
        const encoded = colorMath.linear_srgb_to_srgb(clampedLinear);
        return Math.max(0, Math.min(1, encoded)) * 255;
    }

    function writeOverlayPixel(data, index, red, green, blue, inGamut) {
        if (inGamut) {
            data[index] = red;
            data[index + 1] = green;
            data[index + 2] = blue;
            data[index + 3] = 70;
        } else {
            data[index] = red * OUT_OF_GAMUT_SCALE;
            data[index + 1] = green * OUT_OF_GAMUT_SCALE;
            data[index + 2] = blue * OUT_OF_GAMUT_SCALE;
            data[index + 3] = 163;
        }
    }

    function writeLCPixel(data, index, rawLinearRgb, inGamut, valueCheck, grayRed, grayGreen, grayBlue, edgeRed, edgeGreen, edgeBlue) {
        let red;
        let green;
        let blue;
        if (valueCheck) {
            red = grayRed;
            green = grayGreen;
            blue = grayBlue;
        } else if (inGamut) {
            red = toSrgbByte(rawLinearRgb.r);
            green = toSrgbByte(rawLinearRgb.g);
            blue = toSrgbByte(rawLinearRgb.b);
        } else {
            red = edgeRed;
            green = edgeGreen;
            blue = edgeBlue;
        }
        writeOverlayPixel(data, index, red, green, blue, inGamut);
    }

    global.GamutOverlays = {
        isInSrgbGamut,
        isHCPointInGamut,
        toSrgbByte,
        writeOverlayPixel,
        writeLCPixel
    };
})(globalThis);
