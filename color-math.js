(function (global) {
    const MAX_C = 0.4;

        /* --- 1. Math & Color Space Conversions --- */

        // Shortest signed angular distance in degrees [-180, 180]
        function shortAngleDist(a, b) {
            let d = (b - a) % 360;
            if (d > 180) d -= 360;
            if (d < -180) d += 360;
            return d;
        }

        // Cubic Bezier interpolation
        function bezier3(p0, p1, p2, p3, t) {
            return (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t ** 2 * p2 + t ** 3 * p3;
        }

        // Color Conversion Functions (OKlch <-> OKlab -> Linear sRGB -> sRGB -> Hex)
        function oklch_to_oklab(l, c, h) {
            let h_rad = h * Math.PI / 180;
            return { L: l, a: c * Math.cos(h_rad), b: c * Math.sin(h_rad) };
        }

        function oklab_to_oklch(L, a, b) {
            let c = Math.sqrt(a * a + b * b);
            let h = Math.atan2(b, a) * 180 / Math.PI;
            if (h < 0) h += 360;
            return { l: L, c: c, h: h };
        }

        // Evaluate segment 1 (Start -> Mid) at parameter t [0, 1] using OKlab 3D Cartesian coordinates
        function getPointAtT1(t, cfg) {
            let p0 = oklch_to_oklab(cfg.start.l, cfg.start.c, cfg.start.h);
            let p1 = oklch_to_oklab(cfg.handles.start_out.l, cfg.handles.start_out.c, cfg.handles.start_out.h);
            let p2 = oklch_to_oklab(cfg.handles.m_in.l, cfg.handles.m_in.c, cfg.handles.m_in.h);
            let p3 = oklch_to_oklab(cfg.mid.l, cfg.mid.c, cfg.mid.h);

            let L = bezier3(p0.L, p1.L, p2.L, p3.L, t);
            let a = bezier3(p0.a, p1.a, p2.a, p3.a, t);
            let b = bezier3(p0.b, p1.b, p2.b, p3.b, t);

            return oklab_to_oklch(L, a, b);
        }

        // Evaluate segment 2 (Mid -> End) at parameter t [0, 1] using OKlab 3D Cartesian coordinates
        function getPointAtT2(t, cfg) {
            let p0 = oklch_to_oklab(cfg.mid.l, cfg.mid.c, cfg.mid.h);
            let p1 = oklch_to_oklab(cfg.handles.m_out.l, cfg.handles.m_out.c, cfg.handles.m_out.h);
            let p2 = oklch_to_oklab(cfg.handles.end_in.l, cfg.handles.end_in.c, cfg.handles.end_in.h);
            let p3 = oklch_to_oklab(cfg.end.l, cfg.end.c, cfg.end.h);

            let L = bezier3(p0.L, p1.L, p2.L, p3.L, t);
            let a = bezier3(p0.a, p1.a, p2.a, p3.a, t);
            let b = bezier3(p0.b, p1.b, p2.b, p3.b, t);

            return oklab_to_oklch(L, a, b);
        }

        // Euclidean distance in OKlab / cylindrical OKlch space
        function dist(p1, p2) {
            let h1 = p1.h * Math.PI / 180;
            let h2 = p2.h * Math.PI / 180;
            let x1 = p1.c * Math.cos(h1), y1 = p1.c * Math.sin(h1);
            let x2 = p2.c * Math.cos(h2), y2 = p2.c * Math.sin(h2);
            return Math.sqrt((p2.l - p1.l) ** 2 + (x2 - x1) ** 2 + (y2 - y1) ** 2);
        }

        function oklab_to_linear_srgb(L, a, b) {
            let l_ = L + 0.3963377774 * a + 0.2158037573 * b;
            let m_ = L - 0.1055613458 * a - 0.0638541728 * b;
            let s_ = L - 0.0894841775 * a - 1.2914855480 * b;
            let l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
            return {
                r: +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
                g: -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
                b: -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
            };
        }

        function linear_srgb_to_srgb(c) {
            let abs = Math.abs(c);
            let val = abs > 0.0031308 ? 1.055 * Math.pow(abs, 1 / 2.4) - 0.055 : 12.92 * c;
            return Math.sign(c) * val;
        }

        // Binary-search the maximum in-gamut sRGB chroma along a fixed (l, cosH, sinH) ray
        function findMaxSrgbChroma(l, maxC, cosH, sinH, iterations = 24) {
            if (l <= 0 || l >= 1) return 0;
            let lo = 0;
            let hi = Math.max(0, maxC);
            for (let i = 0; i < iterations; i++) {
                const mid = 0.5 * (lo + hi);
                const test = oklab_to_linear_srgb(l, mid * cosH, mid * sinH);
                if (
                    test.r >= 0 && test.r <= 1 &&
                    test.g >= 0 && test.g <= 1 &&
                    test.b >= 0 && test.b <= 1
                ) {
                    lo = mid;
                } else {
                    hi = mid;
                }
            }
            return lo;
        }

        // Map out-of-gamut OKlch (l, c, h) into sRGB by reducing chroma at constant Lightness and Hue
        function resolveSrgbGamutColor(l, c, h) {
            if (l <= 0) return { l: 0, c: 0, h, lin: { r: 0, g: 0, b: 0 } };
            if (l >= 1) return { l: 1, c: 0, h, lin: { r: 1, g: 1, b: 1 } };

            const hRad = h * Math.PI / 180;
            const cosH = Math.cos(hRad);
            const sinH = Math.sin(hRad);
            const eps = 1e-6;

            const rawLin = oklab_to_linear_srgb(l, c * cosH, c * sinH);
            if (
                rawLin.r >= -eps && rawLin.r <= 1 + eps &&
                rawLin.g >= -eps && rawLin.g <= 1 + eps &&
                rawLin.b >= -eps && rawLin.b <= 1 + eps
            ) {
                return {
                    l,
                    c,
                    h,
                    lin: {
                        r: Math.max(0, Math.min(1, rawLin.r)),
                        g: Math.max(0, Math.min(1, rawLin.g)),
                        b: Math.max(0, Math.min(1, rawLin.b))
                    }
                };
            }

            const mappedC = findMaxSrgbChroma(l, c, cosH, sinH, 24);
            const mappedLin = oklab_to_linear_srgb(l, mappedC * cosH, mappedC * sinH);
            return {
                l,
                c: mappedC,
                h,
                lin: {
                    r: Math.max(0, Math.min(1, mappedLin.r)),
                    g: Math.max(0, Math.min(1, mappedLin.g)),
                    b: Math.max(0, Math.min(1, mappedLin.b))
                }
            };
        }

        // Map out-of-gamut OKlch (l, c, h) to linear sRGB by reducing chroma at constant Lightness and Hue
        function gamut_map_oklch_to_linear_srgb(l, c, h) {
            return resolveSrgbGamutColor(l, c, h).lin;
        }

        function oklch_to_hex(l, c, h, huePreservingGamut) {
            let lin;
            if (huePreservingGamut) {
                lin = gamut_map_oklch_to_linear_srgb(l, c, h);
            } else {
                let lab = oklch_to_oklab(l, c, h);
                lin = oklab_to_linear_srgb(lab.L, lab.a, lab.b);
            }
            let r = Math.max(0, Math.min(1, linear_srgb_to_srgb(lin.r)));
            let g = Math.max(0, Math.min(1, linear_srgb_to_srgb(lin.g)));
            let b = Math.max(0, Math.min(1, linear_srgb_to_srgb(lin.b)));
            let r_h = Math.round(r * 255).toString(16).padStart(2, '0');
            let g_h = Math.round(g * 255).toString(16).padStart(2, '0');
            let b_h = Math.round(b * 255).toString(16).padStart(2, '0');
            return `#${r_h}${g_h}${b_h}`;
        }

        function getPreviewHex(l, c, h, valueCheck, huePreservingGamut) {
            return oklch_to_hex(l, valueCheck ? 0 : c, h, huePreservingGamut);
        }

        // sRGB Hex -> OKlch (For color picker & text input syncing)
        function hex_to_srgb(hex) {
            return {
                r: parseInt(hex.substring(1, 3), 16) / 255,
                g: parseInt(hex.substring(3, 5), 16) / 255,
                b: parseInt(hex.substring(5, 7), 16) / 255
            };
        }

        function srgb_to_linear(c) {
            return c >= 0.04045 ? Math.pow((c + 0.055) / 1.055, 2.4) : c / 12.92;
        }

        function linear_srgb_to_oklab(r, g, b) {
            let l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
            let m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
            let s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
            return {
                L: 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
                a: 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
                b: 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
            };
        }

        function hex_to_oklch(hex) {
            let rgb = hex_to_srgb(hex);
            let lr = srgb_to_linear(rgb.r), lg = srgb_to_linear(rgb.g), lb = srgb_to_linear(rgb.b);
            let lab = linear_srgb_to_oklab(lr, lg, lb);
            let C = Math.sqrt(lab.a ** 2 + lab.b ** 2);
            let h = Math.atan2(lab.b, lab.a) * 180 / Math.PI;
            if (h < 0) h += 360;
            return { l: lab.L, c: Math.min(MAX_C, C), h: h };
        }

        /* --- 2. Curve Sampling & Palette Generation --- */

        // Sample curve evenly across t and clamp chroma to maximal allowed value [0, MAX_C]
        function buildCurveData(getPointFn) {
            let pts = [];
            let totalLen = 0;
            let rawFirst = getPointFn(0);
            let lastPt = {
                l: rawFirst.l,
                c: Math.max(0, Math.min(MAX_C, rawFirst.c)),
                h: rawFirst.h
            };
            pts.push({ t: 0, l: lastPt.l, c: lastPt.c, h: lastPt.h, len: 0 });

            const samples = 100;
            for (let i = 1; i <= samples; i++) {
                let t = i / samples;
                let rawPt = getPointFn(t);
                let pt = {
                    l: rawPt.l,
                    c: Math.max(0, Math.min(MAX_C, rawPt.c)),
                    h: rawPt.h
                };
                totalLen += dist(lastPt, pt);
                pts.push({ t, l: pt.l, c: pt.c, h: pt.h, len: totalLen });
                lastPt = pt;
            }
            return { pts, totalLen };
        }

        // Interpolate color point along pre-sampled curve data by target arc length
        function getPointAtLength(curveData, targetLen) {
            if (targetLen <= 0) return curveData.pts[0];
            if (targetLen >= curveData.totalLen) return curveData.pts[curveData.pts.length - 1];

            for (let i = 0; i < curveData.pts.length - 1; i++) {
                let p1 = curveData.pts[i];
                let p2 = curveData.pts[i + 1];
                if (targetLen >= p1.len && targetLen <= p2.len) {
                    let span = p2.len - p1.len;
                    let ratio = span > 0 ? (targetLen - p1.len) / span : 0;
                    return {
                        l: p1.l + ratio * (p2.l - p1.l),
                        c: p1.c + ratio * (p2.c - p1.c),
                        h: p1.h + shortAngleDist(p1.h, p2.h) * ratio
                    };
                }
            }
            return curveData.pts[curveData.pts.length - 1];
        }

        // Compute normalized target curve positions [0, 1] (even or tonal half-weighted end intervals)
        function getTargetStopFractions(n, tonalScale) {
            const u = new Array(n);
            u[0] = 0;
            u[n - 1] = 1;
            if (!tonalScale || n <= 3) {
                for (let i = 1; i < n - 1; i++) {
                    u[i] = i / (n - 1);
                }
            } else {
                const denom = 2 * (n - 2);
                for (let i = 1; i < n - 1; i++) {
                    u[i] = (2 * i - 1) / denom;
                }
            }
            return u;
        }

        function getPaletteCurves(cfg, frameCache = null) {
            if (frameCache) {
                let entry = frameCache.get(cfg);
                if (entry) return entry;
                entry = {
                    startToMid: buildCurveData(t => getPointAtT1(t, cfg)),
                    midToEnd: buildCurveData(t => getPointAtT2(t, cfg)),
                    palette: null
                };
                frameCache.set(cfg, entry);
                return entry;
            }
            return {
                startToMid: buildCurveData(t => getPointAtT1(t, cfg)),
                midToEnd: buildCurveData(t => getPointAtT2(t, cfg)),
                palette: null
            };
        }

        // Disperse color stops along OKlch curve (even or tonal-weighted), snapping closest swatch to Middle Stop
        function generatePalette(cfg, tonalScale, frameCache = null) {
            let n = cfg.steps;
            if (n < 3) return [cfg.start, cfg.end];

            const cached = getPaletteCurves(cfg, frameCache);
            if (cached.palette) return cached.palette;

            let startToMid = cached.startToMid;
            let midToEnd = cached.midToEnd;
            let startToMidLength = startToMid.totalLen;
            let midToEndLength = midToEnd.totalLen;
            let totalLen = startToMidLength + midToEndLength;

            const u = getTargetStopFractions(n, tonalScale);

            let midIndex = 1;
            let bestDiff = Infinity;
            for (let i = 1; i <= n - 2; i++) {
                let diff = Math.abs(u[i] * totalLen - startToMidLength);
                if (diff < bestDiff) {
                    bestDiff = diff;
                    midIndex = i;
                }
            }

            let palette = [];

            // Distribute Start -> Middle
            const uMid = u[midIndex];
            for (let i = 0; i <= midIndex; i++) {
                if (i === 0) palette.push(cfg.start);
                else if (i === midIndex) palette.push(cfg.mid);
                else {
                    let frac = uMid > 0 ? (u[i] / uMid) : (i / midIndex);
                    palette.push(getPointAtLength(startToMid, frac * startToMidLength));
                }
            }

            // Distribute Middle -> End
            const uRem = 1 - uMid;
            for (let i = midIndex + 1; i < n; i++) {
                if (i === n - 1) palette.push(cfg.end);
                else {
                    let frac = uRem > 0 ? ((u[i] - uMid) / uRem) : ((i - midIndex) / (n - 1 - midIndex));
                    palette.push(getPointAtLength(midToEnd, frac * midToEndLength));
                }
            }
            cached.palette = palette;
            return palette;
        }


    global.ColorMath = { MAX_C, shortAngleDist, bezier3, oklch_to_oklab, oklab_to_oklch, getPointAtT1, getPointAtT2, dist, oklab_to_linear_srgb, linear_srgb_to_srgb, findMaxSrgbChroma, resolveSrgbGamutColor, gamut_map_oklch_to_linear_srgb, oklch_to_hex, getPreviewHex, hex_to_srgb, srgb_to_linear, linear_srgb_to_oklab, hex_to_oklch, buildCurveData, getPointAtLength, getTargetStopFractions, getPaletteCurves, generatePalette };
})(globalThis);
