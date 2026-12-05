(function (global) {
        // Coordinates Mapping to SVG dimensions (300x300 canvas)
        const S = 300, H = 150;
        function mapLC_X(c) { return (c / MAX_C) * S; }
        function mapLC_Y(l) { return (1 - l) * S; } // Y inverted
        function mapHC_X(c, h) { return H + (c / MAX_C) * H * Math.cos(h * Math.PI / 180); }
        function mapHC_Y(c, h) { return H - (c / MAX_C) * H * Math.sin(h * Math.PI / 180); }

        function drawGrids() {
            // L-C Grid
            let gridLC = `<g stroke="#334155" stroke-width="1" stroke-dasharray="2">`;
            for(let i=0; i<=4; i++) {
                gridLC += `<line x1="${(i/4)*S}" y1="0" x2="${(i/4)*S}" y2="${S}" />`;
                gridLC += `<line x1="0" y1="${(i/4)*S}" x2="${S}" y2="${(i/4)*S}" />`;
            }
            gridLC += `</g>`;
            document.getElementById('lc-grid').innerHTML = gridLC;

            // H-C Grid
            let gridHC = `<g stroke="#334155" stroke-width="1" stroke-dasharray="2">`;
            for(let i=1; i<=4; i++) {
                gridHC += `<circle cx="${H}" cy="${H}" r="${(i/4)*H}" fill="none" />`;
            }
            for(let i=0; i<8; i++) {
                let a = (i/8) * 2 * Math.PI;
                gridHC += `<line x1="${H}" y1="${H}" x2="${H + H*Math.cos(a)}" y2="${H - H*Math.sin(a)}" />`;
            }
            gridHC += `</g>`;
            document.getElementById('hc-grid').innerHTML = gridHC;
        }

        const EXPAND_ICON_PATH = `<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4"></path>`;
        const COLLAPSE_ICON_PATH = `<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 9V4m0 5H4m5 0L3 3m12 6V4m0 5h5m-5 0l6-6M9 15v5m0-5H4m5 0l-6 6m12-6v5m0-5h5m-5 0l6 6"></path>`;

        function setExpandedEditor(editor) {
            uiState.expandedEditor = editor;

            const configs = [
                { key: 'LC', cardId: 'card-lc', iconId: 'expand-lc-icon', labelId: 'expand-lc-label', btnId: 'expand-lc-btn' },
                { key: 'HC', cardId: 'card-hc', iconId: 'expand-hc-icon', labelId: 'expand-hc-label', btnId: 'expand-hc-btn' }
            ];

            configs.forEach(c => {
                const isExp = editor === c.key;
                const cardEl = document.getElementById(c.cardId);
                const iconEl = document.getElementById(c.iconId);
                const labelEl = document.getElementById(c.labelId);
                const btnEl = document.getElementById(c.btnId);

                cardEl.classList.toggle('is-expanded', isExp);
                iconEl.innerHTML = isExp ? COLLAPSE_ICON_PATH : EXPAND_ICON_PATH;
                labelEl.textContent = isExp ? 'Collapse' : 'Expand';
                btnEl.title = isExp ? 'Exit full viewport mode (Esc)' : 'Expand editor to full viewport';
            });

            // Lock background scroll on narrow screens while an editor is expanded
            document.body.classList.toggle('overflow-hidden', Boolean(editor));

            // Re-render background canvases at higher resolution when expanded for sharp gamut edges
            cachedLCBackgroundKey = null;
            cachedHCBackgroundKey = null;
            renderLCBackground();
            renderHCBackground();
        }

        let bgRenderedAsPreview = false;
        let cachedHCBackgroundKey = null;
        let cachedHCImg = null;
        let cachedHCImgSize = 0;
        let cachedHCBaseKey = null;
        let cachedHCBase = null;

        function getHCBaseWheel(size) {
            // Base samples stay at L=0.5; size, value preview, and gamut mapping define this cache.
            const key = `${size}|${uiState.valueCheck}|${appState.huePreservingGamut}`;
            if (cachedHCBaseKey === key && cachedHCBase) return cachedHCBase;

            const half = size / 2;
            const eps = 1e-6;
            const count = size * size;
            const rgb = new Uint8ClampedArray(count * 3);
            const coords = new Float32Array(count * 2);
            const withinBase = new Uint8Array(count);

            for (let y = 0; y < size; y++) {
                const dy = half - y;
                for (let x = 0; x < size; x++) {
                    const pIdx = y * size + x;
                    const dx = x - half;
                    const r = Math.sqrt(dx * dx + dy * dy);
                    if (r > half) {
                        withinBase[pIdx] = 2;
                        continue;
                    }

                    const c = (r / half) * MAX_C;
                    const cosH = r > 0 ? dx / r : 1;
                    const sinH = r > 0 ? dy / r : 0;
                    const ca = c * cosH;
                    const cb = c * sinH;
                    coords[pIdx * 2] = ca;
                    coords[pIdx * 2 + 1] = cb;

                    const rawLin = oklab_to_linear_srgb(0.5, ca, cb);
                    const inBase = GamutOverlays.isInSrgbGamut(rawLin, eps);
                    withinBase[pIdx] = inBase ? 1 : 0;

                    let lin = rawLin;
                    if (appState.huePreservingGamut && !inBase) {
                        let aDeg = Math.atan2(dy, dx) * 180 / Math.PI;
                        if (aDeg < 0) aDeg += 360;
                        lin = gamut_map_oklch_to_linear_srgb(0.5, c, aDeg);
                    }

                    const dispLin = uiState.valueCheck ? oklab_to_linear_srgb(0.5, 0, 0) : lin;
                    const cIdx = pIdx * 3;
                    rgb[cIdx] = GamutOverlays.toSrgbByte(dispLin.r);
                    rgb[cIdx + 1] = GamutOverlays.toSrgbByte(dispLin.g);
                    rgb[cIdx + 2] = GamutOverlays.toSrgbByte(dispLin.b);
                }
            }

            cachedHCBaseKey = key;
            cachedHCBase = { rgb, coords, withinBase };
            return cachedHCBase;
        }

        function renderHCBackground(isPreview = false) {
            // HC Background - Radial distance = chroma, Angle = Hue (Base color wheel at L=0.5).
            // During active drags, render at preview resolution and snap to full resolution when released.
            const size = isPreview
                ? (uiState.expandedEditor === 'HC' ? 216 : 150)
                : (uiState.expandedEditor === 'HC' ? 540 : 300);
            const gamutL = appState.huePreservingGamut ? state.mid.l : 0.5;
            if (isPreview) bgRenderedAsPreview = true;
            // The HC overlay depends on resolution, value preview, mapping, and mapped lightness.
            const cacheKey = `${size}|${uiState.valueCheck}|${appState.huePreservingGamut}|${gamutL}`;
            if (cachedHCBackgroundKey === cacheKey) return;
            cachedHCBackgroundKey = cacheKey;

            const hcCanvas = document.getElementById('bg-hc');
            if (hcCanvas.width !== size || hcCanvas.height !== size) {
                hcCanvas.width = size;
                hcCanvas.height = size;
            }
            const hcCtx = hcCanvas.getContext('2d');
            if (!cachedHCImg || cachedHCImgSize !== size) {
                cachedHCImg = hcCtx.createImageData(size, size);
                cachedHCImgSize = size;
            }
            const hcImg = cachedHCImg;
            const data = hcImg.data;
            const base = getHCBaseWheel(size);
            const baseRgb = base.rgb;
            const coords = base.coords;
            const withinBase = base.withinBase;
            const eps = 1e-6;
            const totalPixels = size * size;

            for (let pIdx = 0; pIdx < totalPixels; pIdx++) {
                const idx = pIdx * 4;
                const bState = withinBase[pIdx];
                if (bState === 2) {
                    data[idx + 3] = 0;
                    continue;
                }

                const ca = coords[pIdx * 2];
                const cb = coords[pIdx * 2 + 1];
                const inGamut = GamutOverlays.isHCPointInGamut(
                    appState.huePreservingGamut, gamutL, ca, cb, bState, eps
                );

                const cIdx = pIdx * 3;
                const sr = baseRgb[cIdx];
                const sg = baseRgb[cIdx + 1];
                const sb = baseRgb[cIdx + 2];
                GamutOverlays.writeOverlayPixel(data, idx, sr, sg, sb, inGamut);
            }
            hcCtx.putImageData(hcImg, 0, 0);
        }

        let cachedLCBackgroundKey = null;
        let cachedLCImg = null;
        let cachedLCImgSize = 0;
        function renderLCBackground(isPreview = false) {
            // LC Background - Lightness changes vertically, hue syncs with middle stop.
            // During active drags, render at preview resolution and snap to full resolution when released.
            const size = isPreview
                ? (uiState.expandedEditor === 'LC' ? 216 : 150)
                : (uiState.expandedEditor === 'LC' ? 540 : 300);
            if (isPreview) bgRenderedAsPreview = true;
            // The LC pixels depend on middle hue, resolution, value preview, and gamut mapping.
            const cacheKey = `${state.mid.h}|${size}|${uiState.valueCheck}|${appState.huePreservingGamut}`;
            if (cachedLCBackgroundKey === cacheKey) return;
            cachedLCBackgroundKey = cacheKey;

            const lcCanvas = document.getElementById('bg-lc');
            if (lcCanvas.width !== size || lcCanvas.height !== size) {
                lcCanvas.width = size;
                lcCanvas.height = size;
            }
            const lcCtx = lcCanvas.getContext('2d');
            if (!cachedLCImg || cachedLCImgSize !== size) {
                cachedLCImg = lcCtx.createImageData(size, size);
                cachedLCImgSize = size;
            }
            const lcImg = cachedLCImg;
            const data = lcImg.data;
            const hRad = state.mid.h * Math.PI / 180;
            const cosH = Math.cos(hRad);
            const sinH = Math.sin(hRad);
            const eps = 1e-6;
            for (let y = 0; y < size; y++) {
                const l = 1 - (y / size);
                let rowMaxC = MAX_C;
                let edgeSr = 0, edgeSg = 0, edgeSb = 0;
                let graySr = 0, graySg = 0, graySb = 0;

                if (uiState.valueCheck) {
                    const grayLin = oklab_to_linear_srgb(l, 0, 0);
                    graySr = Math.max(0, Math.min(1, linear_srgb_to_srgb(Math.max(0, Math.min(1, grayLin.r))))) * 255;
                    graySg = Math.max(0, Math.min(1, linear_srgb_to_srgb(Math.max(0, Math.min(1, grayLin.g))))) * 255;
                    graySb = Math.max(0, Math.min(1, linear_srgb_to_srgb(Math.max(0, Math.min(1, grayLin.b))))) * 255;
                }

                if (appState.huePreservingGamut) {
                    rowMaxC = findMaxSrgbChroma(l, MAX_C, cosH, sinH, 20);
                    if (!uiState.valueCheck) {
                        const edgeLin = oklab_to_linear_srgb(l, rowMaxC * cosH, rowMaxC * sinH);
                        edgeSr = Math.max(0, Math.min(1, linear_srgb_to_srgb(Math.max(0, Math.min(1, edgeLin.r))))) * 255;
                        edgeSg = Math.max(0, Math.min(1, linear_srgb_to_srgb(Math.max(0, Math.min(1, edgeLin.g))))) * 255;
                        edgeSb = Math.max(0, Math.min(1, linear_srgb_to_srgb(Math.max(0, Math.min(1, edgeLin.b))))) * 255;
                    }
                }

                for (let x = 0; x < size; x++) {
                    const c = (x / size) * MAX_C;
                    const rawLin = oklab_to_linear_srgb(l, c * cosH, c * sinH);
                    const withinSrgb = GamutOverlays.isInSrgbGamut(rawLin, eps);
                    const inGamut = !appState.huePreservingGamut || withinSrgb;

                    const idx = (y * size + x) * 4;
                    GamutOverlays.writeLCPixel(
                        data, idx, rawLin, inGamut, uiState.valueCheck,
                        graySr, graySg, graySb, edgeSr, edgeSg, edgeSb
                    );
                }
            }
            lcCtx.putImageData(lcImg, 0, 0);
        }

        function setLine(id, x1, y1, x2, y2) {
            let el = document.getElementById(id);
            el.setAttribute('x1', x1); el.setAttribute('y1', y1);
            el.setAttribute('x2', x2); el.setAttribute('y2', y2);
        }

        function setPt(id, x, y) {
            let el = document.getElementById(id);
            el.setAttribute('cx', x); el.setAttribute('cy', y);
        }

        function getPolyline(pts, mapX, mapY) {
            return pts.reduce((acc, p, i) => acc + (i === 0 ? "M " : "L ") + `${mapX(p)} ${mapY(p)} `, "");
        }

        function updateSVGs(activeOnly = false, frameCache = null) {
            // Render non-selected palettes as 25% opacity interactive ghosts (click to switch active palette)
            const lcGhosts = document.getElementById('lc-ghosts');
            const hcGhosts = document.getElementById('hc-ghosts');
            if (!activeOnly) {
                let lcGhostHtml = '';
                let hcGhostHtml = '';

                appState.palettes.forEach((cfg, idx) => {
                    if (idx === appState.activeIndex) return;
                    const curves = getPaletteCurves(cfg, frameCache);
                    const gStartToMid = curves.startToMid.pts;
                    const gMidToEnd = curves.midToEnd.pts;

                    const lcD1 = getPolyline(gStartToMid, p => mapLC_X(p.c), p => mapLC_Y(p.l));
                    const lcD2 = getPolyline(gMidToEnd, p => mapLC_X(p.c), p => mapLC_Y(p.l));

                    const hcD1 = getPolyline(gStartToMid, p => mapHC_X(p.c, p.h), p => mapHC_Y(p.c, p.h));
                    const hcD2 = getPolyline(gMidToEnd, p => mapHC_X(p.c, p.h), p => mapHC_Y(p.c, p.h));

                    let lcStopsHtml = '';
                    let hcStopsHtml = '';
                    keys.forEach(k => {
                        const pt = cfg[k];
                        const hex = getPreviewHex(pt.l, pt.c, pt.h);
                        const lx = mapLC_X(pt.c);
                        const ly = mapLC_Y(pt.l);
                        const hx = mapHC_X(pt.c, pt.h);
                        const hy = mapHC_Y(pt.c, pt.h);

                        lcStopsHtml += `<circle cx="${lx}" cy="${ly}" class="ghost-main-point" />` +
                                       `<circle cx="${lx}" cy="${ly}" class="ghost-inner-point" fill="${hex}" />`;
                        hcStopsHtml += `<circle cx="${hx}" cy="${hy}" class="ghost-main-point" />` +
                                       `<circle cx="${hx}" cy="${hy}" class="ghost-inner-point" fill="${hex}" />`;
                    });

                    const ghostTitle = escapeHtml(getPaletteDisplayName(cfg, idx));
                    lcGhostHtml += `<g class="ghost-palette" data-palette-index="${idx}">` +
                                   `<title>${ghostTitle} (Click to select)</title>` +
                                   `<path d="${lcD1}" class="ghost-hit-curve" /><path d="${lcD2}" class="ghost-hit-curve" />` +
                                   `<path d="${lcD1}" class="curve-1" /><path d="${lcD2}" class="curve-2" />${lcStopsHtml}</g>`;
                    hcGhostHtml += `<g class="ghost-palette" data-palette-index="${idx}">` +
                                   `<title>${ghostTitle} (Click to select)</title>` +
                                   `<path d="${hcD1}" class="ghost-hit-curve" /><path d="${hcD2}" class="ghost-hit-curve" />` +
                                   `<path d="${hcD1}" class="curve-1" /><path d="${hcD2}" class="curve-2" />${hcStopsHtml}</g>`;
                });

                lcGhosts.innerHTML = lcGhostHtml;
                hcGhosts.innerHTML = hcGhostHtml;
            }

            const activeCurves = getPaletteCurves(state, frameCache);
            let startToMid = activeCurves.startToMid.pts;
            let midToEnd = activeCurves.midToEnd.pts;

            // L-C Paths - following the OKlab evaluated points
            document.getElementById('lc-curve-1').setAttribute('d', getPolyline(startToMid, p => mapLC_X(p.c), p => mapLC_Y(p.l)));
            document.getElementById('lc-curve-2').setAttribute('d', getPolyline(midToEnd, p => mapLC_X(p.c), p => mapLC_Y(p.l)));

            // H-C Paths
            document.getElementById('hc-curve-1').setAttribute('d', getPolyline(startToMid, p => mapHC_X(p.c, p.h), p => mapHC_Y(p.c, p.h)));
            document.getElementById('hc-curve-2').setAttribute('d', getPolyline(midToEnd, p => mapHC_X(p.c, p.h), p => mapHC_Y(p.c, p.h)));

            // Handles LC
            setLine('lc-h1-line', mapLC_X(state.start.c), mapLC_Y(state.start.l), mapLC_X(state.handles.start_out.c), mapLC_Y(state.handles.start_out.l));
            setLine('lc-h2-line', mapLC_X(state.handles.m_in.c), mapLC_Y(state.handles.m_in.l), mapLC_X(state.mid.c), mapLC_Y(state.mid.l));
            setLine('lc-h3-line', mapLC_X(state.mid.c), mapLC_Y(state.mid.l), mapLC_X(state.handles.m_out.c), mapLC_Y(state.handles.m_out.l));
            setLine('lc-h4-line', mapLC_X(state.handles.end_in.c), mapLC_Y(state.handles.end_in.l), mapLC_X(state.end.c), mapLC_Y(state.end.l));

            // Handles HC
            setLine('hc-h1-line', mapHC_X(state.start.c, state.start.h), mapHC_Y(state.start.c, state.start.h), mapHC_X(state.handles.start_out.c, state.handles.start_out.h), mapHC_Y(state.handles.start_out.c, state.handles.start_out.h));
            setLine('hc-h2-line', mapHC_X(state.handles.m_in.c, state.handles.m_in.h), mapHC_Y(state.handles.m_in.c, state.handles.m_in.h), mapHC_X(state.mid.c, state.mid.h), mapHC_Y(state.mid.c, state.mid.h));
            setLine('hc-h3-line', mapHC_X(state.mid.c, state.mid.h), mapHC_Y(state.mid.c, state.mid.h), mapHC_X(state.handles.m_out.c, state.handles.m_out.h), mapHC_Y(state.handles.m_out.c, state.handles.m_out.h));
            setLine('hc-h4-line', mapHC_X(state.handles.end_in.c, state.handles.end_in.h), mapHC_Y(state.handles.end_in.c, state.handles.end_in.h), mapHC_X(state.end.c, state.end.h), mapHC_Y(state.end.c, state.end.h));

            // Nodes LC
            setPt('lc-start', mapLC_X(state.start.c), mapLC_Y(state.start.l));
            setPt('lc-m', mapLC_X(state.mid.c), mapLC_Y(state.mid.l));
            setPt('lc-end', mapLC_X(state.end.c), mapLC_Y(state.end.l));
            setPt('lc-h-start-out', mapLC_X(state.handles.start_out.c), mapLC_Y(state.handles.start_out.l));
            setPt('lc-h-m-in', mapLC_X(state.handles.m_in.c), mapLC_Y(state.handles.m_in.l));
            setPt('lc-h-m-out', mapLC_X(state.handles.m_out.c), mapLC_Y(state.handles.m_out.l));
            setPt('lc-h-end-in', mapLC_X(state.handles.end_in.c), mapLC_Y(state.handles.end_in.l));

            // Nodes HC
            setPt('hc-start', mapHC_X(state.start.c, state.start.h), mapHC_Y(state.start.c, state.start.h));
            setPt('hc-m', mapHC_X(state.mid.c, state.mid.h), mapHC_Y(state.mid.c, state.mid.h));
            setPt('hc-end', mapHC_X(state.end.c, state.end.h), mapHC_Y(state.end.c, state.end.h));
            setPt('hc-h-start-out', mapHC_X(state.handles.start_out.c, state.handles.start_out.h), mapHC_Y(state.handles.start_out.c, state.handles.start_out.h));
            setPt('hc-h-m-in', mapHC_X(state.handles.m_in.c, state.handles.m_in.h), mapHC_Y(state.handles.m_in.c, state.handles.m_in.h));
            setPt('hc-h-m-out', mapHC_X(state.handles.m_out.c, state.handles.m_out.h), mapHC_Y(state.handles.m_out.c, state.handles.m_out.h));
            setPt('hc-h-end-in', mapHC_X(state.handles.end_in.c, state.handles.end_in.h), mapHC_Y(state.handles.end_in.c, state.handles.end_in.h));

            // Reflect lock state visually on stop points and their handles
            document.getElementById('lc-start').classList.toggle('is-locked', state.locked.start);
            document.getElementById('hc-start').classList.toggle('is-locked', state.locked.start);
            document.getElementById('lc-h-start-out').classList.toggle('is-locked', state.locked.start);
            document.getElementById('hc-h-start-out').classList.toggle('is-locked', state.locked.start);

            document.getElementById('lc-m').classList.toggle('is-locked', state.locked.mid);
            document.getElementById('hc-m').classList.toggle('is-locked', state.locked.mid);
            document.getElementById('lc-h-m-in').classList.toggle('is-locked', state.locked.mid);
            document.getElementById('hc-h-m-in').classList.toggle('is-locked', state.locked.mid);
            document.getElementById('lc-h-m-out').classList.toggle('is-locked', state.locked.mid);
            document.getElementById('hc-h-m-out').classList.toggle('is-locked', state.locked.mid);

            document.getElementById('lc-end').classList.toggle('is-locked', state.locked.end);
            document.getElementById('hc-end').classList.toggle('is-locked', state.locked.end);
            document.getElementById('lc-h-end-in').classList.toggle('is-locked', state.locked.end);
            document.getElementById('hc-h-end-in').classList.toggle('is-locked', state.locked.end);

            // Inner Nodes Colors
            ['start', 'mid', 'end'].forEach(k => {
                let pt = state[k];
                let hex = getPreviewHex(pt.l, pt.c, pt.h);
                document.getElementById(`lc-${k === 'mid' ? 'm' : k}-inner`).style.color = hex;
                document.getElementById(`hc-${k === 'mid' ? 'm' : k}-inner`).style.color = hex;
                setPt(`lc-${k === 'mid' ? 'm' : k}-inner`, mapLC_X(pt.c), mapLC_Y(pt.l));
                setPt(`hc-${k === 'mid' ? 'm' : k}-inner`, mapHC_X(pt.c, pt.h), mapHC_Y(pt.c, pt.h));
            });
        }

        // Unified Pointer Events (mouse, touch, stylus) for SVG dragging and palette row reordering
        function initInteractions() {
            const svgLC = document.getElementById('svg-lc');
            const svgHC = document.getElementById('svg-hc');

            function isTargetLocked(targetType, targetKey) {
                if (targetType === 'point') return Boolean(state.locked[targetKey]);
                if (targetType === 'handle') return isHandleLocked(targetKey);
                return false;
            }

            function register(id, space, targetType, targetKey) {
                const el = document.getElementById(id);
                el.addEventListener('pointerdown', (e) => {
                    if (!isPrimaryPointerAction(e) || activePointerId !== null) return;
                    e.stopPropagation();
                    if (isTargetLocked(targetType, targetKey)) return; // Block drag if stop or its handles are locked
                    e.preventDefault();

                    activePointerId = e.pointerId;
                    if (el.setPointerCapture) {
                        try { el.setPointerCapture(e.pointerId); } catch (_) {}
                    }
                    dragging = {
                        type: targetType,
                        key: targetKey,
                        startState: targetType === 'point' && targetKey === 'mid'
                            ? clonePaletteConfig(state)
                            : null
                    };
                    dragSpace = space;
                    dragChanged = false;
                    beginPendingUndo();
                });
            }

            // Register points
            register('lc-start', 'LC', 'point', 'start');
            register('lc-m', 'LC', 'point', 'mid');
            register('lc-end', 'LC', 'point', 'end');
            register('hc-start', 'HC', 'point', 'start');
            register('hc-m', 'HC', 'point', 'mid');
            register('hc-end', 'HC', 'point', 'end');

            // Register handles
            register('lc-h-start-out', 'LC', 'handle', 'start_out');
            register('lc-h-m-in',  'LC', 'handle', 'm_in');
            register('lc-h-m-out', 'LC', 'handle', 'm_out');
            register('lc-h-end-in',  'LC', 'handle', 'end_in');
            register('hc-h-start-out', 'HC', 'handle', 'start_out');
            register('hc-h-m-in',  'HC', 'handle', 'm_in');
            register('hc-h-m-out', 'HC', 'handle', 'm_out');
            register('hc-h-end-in',  'HC', 'handle', 'end_in');

            function getPointerCoords(e, svg) {
                const pt = svg.createSVGPoint();
                pt.x = e.clientX; pt.y = e.clientY;
                return pt.matrixTransform(svg.getScreenCTM().inverse());
            }

            // Register SVG background dragging for global stop/handle translation
            function registerBackgroundDrag(svg, space) {
                svg.addEventListener('pointerdown', (e) => {
                    if (!isPrimaryPointerAction(e) || activePointerId !== null) return;
                    if (e.target && e.target.classList && e.target.classList.contains('point')) return;
                    if (e.target && e.target.closest && e.target.closest('[data-palette-index]')) return;
                    e.preventDefault();

                    activePointerId = e.pointerId;
                    if (svg.setPointerCapture) {
                        try { svg.setPointerCapture(e.pointerId); } catch (_) {}
                    }
                    bgDragging = true;
                    bgDragSpace = space;
                    bgStartLoc = getPointerCoords(e, svg);
                    bgStartState = clonePaletteConfig(state);
                    dragChanged = false;
                    beginPendingUndo();
                    svg.classList.add('is-panning');

                    if (space === 'HC') {
                        const dx0 = bgStartLoc.x - H;
                        const dy0 = H - bgStartLoc.y;
                        bgPrevAngle = Math.atan2(dy0, dx0) * 180 / Math.PI;
                        bgCumDH = 0;
                    }
                });
            }

            registerBackgroundDrag(svgLC, 'LC');
            registerBackgroundDrag(svgHC, 'HC');

            // Allow switching active palette by clicking an inactive (ghost) curve in 2D visual editors
            function registerGhostSelection(ghostContainerId) {
                const ghostContainer = document.getElementById(ghostContainerId);
                if (!ghostContainer) return;

                ghostContainer.addEventListener('pointerdown', (e) => {
                    if (e.target.closest('[data-palette-index]')) {
                        e.stopPropagation();
                    }
                });
                ghostContainer.addEventListener('click', (e) => {
                    const ghostGroup = e.target.closest('[data-palette-index]');
                    if (!ghostGroup) return;
                    e.stopPropagation();
                    const idx = parseInt(ghostGroup.dataset.paletteIndex, 10);
                    if (!Number.isNaN(idx)) {
                        selectPaletteRow(idx);
                    }
                });
            }

            registerGhostSelection('lc-ghosts');
            registerGhostSelection('hc-ghosts');

            function applyBackgroundDrag(loc, shiftPressed) {
                if (!bgDragging || !bgStartState) return;
                dragChanged = true;

                if (bgDragSpace === 'LC') {
                    let dx = loc.x - bgStartLoc.x;
                    let dy = loc.y - bgStartLoc.y;

                    if (shiftPressed) {
                        if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
                        else dx = 0;
                    }

                    const dC = (dx / S) * MAX_C;
                    const dL = -(dy / S);

                    keys.forEach(k => {
                        if (!bgStartState.locked[k]) {
                            state[k].l = Math.max(0, Math.min(1, bgStartState[k].l + dL));
                            state[k].c = Math.max(0, Math.min(MAX_C, bgStartState[k].c + dC));
                        }
                    });

                    ['start_out', 'm_in', 'm_out', 'end_in'].forEach(hk => {
                        if (!isHandleLocked(hk, bgStartState)) {
                            const handle = state.handles[hk];
                            const startHandle = bgStartState.handles[hk];
                            const l = startHandle.l + dL;
                            const c = startHandle.c + dC;
                            if (state.handlesLinked && !bgStartState.locked.mid && (hk === 'm_in' || hk === 'm_out')) {
                                handle.l = l;
                                handle.c = c;
                            } else {
                                handle.l = Math.max(0, Math.min(1, l));
                                handle.c = Math.max(0, Math.min(MAX_C, c));
                            }
                        }
                    });
                } else {
                    const dx0 = bgStartLoc.x - H;
                    const dy0 = H - bgStartLoc.y;
                    const r0 = Math.sqrt(dx0 * dx0 + dy0 * dy0);

                    const dx1 = loc.x - H;
                    const dy1 = H - loc.y;
                    const r1 = Math.sqrt(dx1 * dx1 + dy1 * dy1);
                    const a1 = Math.atan2(dy1, dx1) * 180 / Math.PI;

                    bgCumDH += shortAngleDist(bgPrevAngle, a1);
                    bgPrevAngle = a1;

                    let dr = r1 - r0;
                    let dH = bgCumDH;

                    if (shiftPressed) {
                        const radialDist = Math.abs(dr);
                        const rRef = Math.max(20, (r0 + r1) / 2);
                        const angularDist = rRef * Math.abs(dH * Math.PI / 180);
                        if (radialDist >= angularDist) dH = 0;
                        else dr = 0;
                    }

                    const dC = (dr / H) * MAX_C;

                    keys.forEach(k => {
                        if (!bgStartState.locked[k]) {
                            state[k].c = Math.max(0, Math.min(MAX_C, bgStartState[k].c + dC));
                            state[k].h = ((bgStartState[k].h + dH) % 360 + 360) % 360;
                        }
                    });

                    ['start_out', 'm_in', 'm_out', 'end_in'].forEach(hk => {
                        if (!isHandleLocked(hk, bgStartState)) {
                            const handle = state.handles[hk];
                            const c = bgStartState.handles[hk].c + dC;
                            if (state.handlesLinked && !bgStartState.locked.mid && (hk === 'm_in' || hk === 'm_out')) {
                                handle.c = c;
                            } else {
                                handle.c = Math.max(0, Math.min(MAX_C, c));
                            }
                            handle.h = ((bgStartState.handles[hk].h + dH) % 360 + 360) % 360;
                        }
                    });
                }

                if (state.handlesLinked && !bgStartState.locked.mid) {
                    alignMiddleHandles(state);
                    clampMiddleHandles(state);
                }

                scheduleInteractiveUpdate({ activeOnly: true, isDragging: true, deferSave: true });
            }

            function handleMove(e) {
                if (activePointerId !== null && e.pointerId !== activePointerId) return;
                if (rowDragging) {
                    if (typeof e.clientY === 'number') {
                        updateRowDropIndicator(e.clientY);
                    }
                    return;
                }
                if (bgDragging) {
                    const svg = bgDragSpace === 'LC' ? svgLC : svgHC;
                    const loc = getPointerCoords(e, svg);
                    lastBgMoveEvent = { loc, shiftKey: !!e.shiftKey };
                    applyBackgroundDrag(loc, !!e.shiftKey);
                    return;
                }
                if (!dragging) return;
                dragChanged = true;
                let svg = dragSpace === 'LC' ? svgLC : svgHC;
                let loc = getPointerCoords(e, svg);

                let targetObj = dragging.type === 'point' ? state[dragging.key] : state.handles[dragging.key];

                let old_m_lab = null;
                if (dragging.key === 'mid' && dragging.type === 'point') {
                    old_m_lab = oklch_to_oklab(state.mid.l, state.mid.c, state.mid.h);
                }

                if (dragSpace === 'LC') {
                    let c = (loc.x / S) * MAX_C;
                    let l = 1 - (loc.y / S);
                    targetObj.c = Math.max(0, Math.min(MAX_C, c));
                    targetObj.l = Math.max(0, Math.min(1, l));
                } else {
                    let dx = loc.x - H;
                    let dy = H - loc.y; // Un-invert Y for trig
                    let r = Math.sqrt(dx*dx + dy*dy);
                    let a = Math.atan2(dy, dx) * 180 / Math.PI;
                    if (a < 0) a += 360;

                    targetObj.c = Math.max(0, Math.min(MAX_C, (r / H) * MAX_C));
                    targetObj.h = a;
                }

                // If moving Mid, cleanly shift its handles using OKlab Cartesian space
                if (old_m_lab) {
                    let new_m_lab = oklch_to_oklab(state.mid.l, state.mid.c, state.mid.h);
                    const startMidLab = state.handlesLinked && dragging.startState
                        ? oklch_to_oklab(
                            dragging.startState.mid.l,
                            dragging.startState.mid.c,
                            dragging.startState.mid.h
                        )
                        : old_m_lab;
                    let dL = new_m_lab.L - startMidLab.L;
                    let da = new_m_lab.a - startMidLab.a;
                    let db = new_m_lab.b - startMidLab.b;

                    ['m_in', 'm_out'].forEach(hk => {
                        let hndl = state.handles[hk];
                        const sourceHandle = state.handlesLinked && dragging.startState
                            ? dragging.startState.handles[hk]
                            : hndl;
                        let labH = oklch_to_oklab(sourceHandle.l, sourceHandle.c, sourceHandle.h);
                        let newLch = oklab_to_oklch(labH.L + dL, labH.a + da, labH.b + db);
                        hndl.l = newLch.l;
                        hndl.c = newLch.c;
                        hndl.h = newLch.h;
                    });
                    if (state.handlesLinked) {
                        alignMiddleHandles(state);
                    }
                    clampMiddleHandles(state);
                }

                // When linked, keep the middle handles collinear in OKlab space while preserving their different lengths.
                if (state.handlesLinked && (dragging.key === 'm_in' || dragging.key === 'm_out')) {
                    let masterKey = dragging.key;
                    let syncKey = masterKey === 'm_in' ? 'm_out' : 'm_in';

                    let pMaster = state.handles[masterKey];
                    let pSync = state.handles[syncKey];

                    let labM = oklch_to_oklab(state.mid.l, state.mid.c, state.mid.h);
                    let labMaster = oklch_to_oklab(pMaster.l, pMaster.c, pMaster.h);
                    let labSync = oklch_to_oklab(pSync.l, pSync.c, pSync.h);

                    // Compute vector from Mid to Master and Mid to Sync
                    let vMaster = { L: labMaster.L - labM.L, a: labMaster.a - labM.a, b: labMaster.b - labM.b };
                    let vSync = { L: labSync.L - labM.L, a: labSync.a - labM.a, b: labSync.b - labM.b };

                    let lenMaster = Math.sqrt(vMaster.L**2 + vMaster.a**2 + vMaster.b**2);
                    let lenSync = Math.sqrt(vSync.L**2 + vSync.a**2 + vSync.b**2);

                    if (lenMaster > 0) {
                        let k = lenSync / lenMaster;
                        let newL = labM.L - vMaster.L * k;
                        let newA = labM.a - vMaster.a * k;
                        let newB = labM.b - vMaster.b * k;

                        let newLch = oklab_to_oklch(newL, newA, newB);
                        pSync.l = Math.max(0, Math.min(1, newLch.l));
                        pSync.c = Math.max(0, Math.min(MAX_C, newLch.c));
                        pSync.h = newLch.h;
                    }
                }

                scheduleInteractiveUpdate({ activeOnly: true, isDragging: true, deferSave: true });
            }

            function finishDrag(e) {
                if (activePointerId !== null && e && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
                if (rowDragging) {
                    finishRowDrag();
                    return;
                }
                const wasDragging = Boolean(dragging || bgDragging);
                const hadChanges = dragChanged;
                activePointerId = null;
                dragging = null;
                bgDragging = false;
                bgDragSpace = null;
                bgStartLoc = null;
                bgStartState = null;
                lastBgMoveEvent = null;
                svgLC.classList.remove('is-panning');
                svgHC.classList.remove('is-panning');

                if (wasDragging) {
                    if (hadChanges) {
                        flushInteractiveUpdateIfNeeded(true);
                        commitPendingUndo();
                    } else {
                        pendingSnapshot = null;
                    }
                }
            }

            window.addEventListener('pointermove', handleMove);
            window.addEventListener('pointerup', finishDrag);
            window.addEventListener('pointercancel', finishDrag);
            window.addEventListener('keydown', (e) => {
                if (e.key === 'Shift' && bgDragging && lastBgMoveEvent) {
                    applyBackgroundDrag(lastBgMoveEvent.loc, true);
                }
            });
            window.addEventListener('keyup', (e) => {
                if (e.key === 'Shift' && bgDragging && lastBgMoveEvent) {
                    applyBackgroundDrag(lastBgMoveEvent.loc, false);
                }
            });
        }


    global.Palette2DEditor = {
        drawGrids, setExpandedEditor, renderHCBackground, renderLCBackground, updateSVGs, initInteractions,
        isBackgroundPreviewRendered: () => bgRenderedAsPreview,
        clearBackgroundPreview: () => { bgRenderedAsPreview = false; }
    };
})(globalThis);
