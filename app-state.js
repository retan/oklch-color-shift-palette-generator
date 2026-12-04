(function (global) {
    const DEFAULT_PALETTE_NAME = 'OKlch Color Shift';
    const MAX_C = global.ColorMath.MAX_C;
    const MAX_UNDO_HISTORY = 50;

    function createDefaultPaletteConfig() {
        return {
            name: '',
            start: { l: 0.2, c: 0.12, h: 260 },
            mid: { l: 0.6, c: 0.35, h: 320 },
            end: { l: 0.95, c: 0.08, h: 50 },
            handles: {
                start_out: { l: 0.35, c: 0.2, h: 290 },
                m_in: { l: 0.45, c: 0.3, h: 300 },
                m_out: { l: 0.75, c: 0.4, h: 340 },
                end_in: { l: 0.8, c: 0.2, h: 10 }
            },
            handlesLinked: true,
            locked: { start: false, mid: false, end: false },
            steps: 5
        };
    }

    function clonePaletteConfig(cfg) {
        return {
            name: typeof cfg.name === 'string' ? cfg.name : '',
            start: { ...cfg.start },
            mid: { ...cfg.mid },
            end: { ...cfg.end },
            handles: {
                start_out: { ...cfg.handles.start_out },
                m_in: { ...cfg.handles.m_in },
                m_out: { ...cfg.handles.m_out },
                end_in: { ...cfg.handles.end_in }
            },
            handlesLinked: cfg.handlesLinked !== false,
            locked: { ...cfg.locked },
            steps: cfg.steps
        };
    }

    function getPaletteName(name) {
        const normalized = typeof name === 'string' ? name.trim().slice(0, 128) : '';
        return normalized || DEFAULT_PALETTE_NAME;
    }

    function getPaletteDisplayName(cfg, index) {
        const trimmed = cfg && typeof cfg.name === 'string' ? cfg.name.trim() : '';
        return trimmed || `Palette #${index + 1}`;
    }

    function sanitizePoint(pt, fallback) {
        if (!pt || typeof pt !== 'object') return { ...fallback };
        const l = Number.isFinite(Number(pt.l)) ? Math.max(0, Math.min(1, Number(pt.l))) : fallback.l;
        const c = Number.isFinite(Number(pt.c)) ? Math.max(0, Math.min(MAX_C, Number(pt.c))) : fallback.c;
        const rawH = Number(pt.h);
        const h = Number.isFinite(rawH) ? ((rawH % 360) + 360) % 360 : fallback.h;
        return { l, c, h };
    }

    function sanitizePaletteConfig(raw) {
        const def = createDefaultPaletteConfig();
        if (!raw || typeof raw !== 'object') return def;
        const rawHandles = raw.handles && typeof raw.handles === 'object' ? raw.handles : {};
        const rawLocked = raw.locked && typeof raw.locked === 'object' ? raw.locked : {};
        const rawSteps = parseInt(raw.steps, 10);
        const steps = Number.isFinite(rawSteps) ? Math.max(3, Math.min(32, rawSteps)) : def.steps;

        return {
            name: typeof raw.name === 'string' ? raw.name.trim().slice(0, 48) : '',
            start: sanitizePoint(raw.start, def.start),
            mid: sanitizePoint(raw.mid, def.mid),
            end: sanitizePoint(raw.end === undefined ? raw.stop : raw.end, def.end),
            handles: {
                start_out: sanitizePoint(rawHandles.start_out, def.handles.start_out),
                m_in: sanitizePoint(rawHandles.m_in, def.handles.m_in),
                m_out: sanitizePoint(rawHandles.m_out, def.handles.m_out),
                end_in: sanitizePoint(rawHandles.end_in === undefined ? rawHandles.stop_in : rawHandles.end_in, def.handles.end_in)
            },
            handlesLinked: raw.handlesLinked === undefined ? def.handlesLinked : Boolean(raw.handlesLinked),
            locked: {
                start: Boolean(rawLocked.start),
                mid: Boolean(rawLocked.mid),
                end: Boolean(rawLocked.end === undefined ? rawLocked.stop : rawLocked.end)
            },
            steps
        };
    }

    function synchronizePaletteSteps(appState) {
        if (!appState.syncPaletteSteps) return;
        const active = appState.palettes[appState.activeIndex];
        if (!active) return;
        appState.palettes.forEach(cfg => {
            cfg.steps = active.steps;
        });
    }

    function createSessionData(appState) {
        return {
            version: 1,
            activeIndex: appState.activeIndex,
            paletteName: getPaletteName(appState.paletteName),
            tonalScale: appState.tonalScale,
            huePreservingGamut: appState.huePreservingGamut,
            syncPaletteSteps: appState.syncPaletteSteps,
            palettes: appState.palettes.map(clonePaletteConfig)
        };
    }

    function restoreSessionState(appState, parsed) {
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.palettes) || parsed.palettes.length === 0) {
            return false;
        }
        appState.palettes = parsed.palettes.map(sanitizePaletteConfig);
        const nextActive = Number.isInteger(parsed.activeIndex) ? parsed.activeIndex : 0;
        appState.activeIndex = Math.max(0, Math.min(nextActive, appState.palettes.length - 1));
        appState.paletteName = getPaletteName(parsed.paletteName);
        appState.tonalScale = Boolean(parsed.tonalScale);
        appState.huePreservingGamut = Boolean(parsed.huePreservingGamut);
        appState.syncPaletteSteps = typeof parsed.syncPaletteSteps === 'boolean' ? parsed.syncPaletteSteps : false;
        synchronizePaletteSteps(appState);
        return true;
    }

    function captureSnapshot(appState) {
        return {
            palettes: appState.palettes.map(clonePaletteConfig),
            activeIndex: appState.activeIndex,
            paletteName: getPaletteName(appState.paletteName),
            tonalScale: appState.tonalScale,
            huePreservingGamut: appState.huePreservingGamut,
            syncPaletteSteps: appState.syncPaletteSteps
        };
    }

    function restoreSnapshot(appState, snapshot) {
        if (!snapshot) return false;
        appState.palettes = snapshot.palettes.map(clonePaletteConfig);
        appState.activeIndex = Math.max(0, Math.min(snapshot.activeIndex, appState.palettes.length - 1));
        appState.paletteName = getPaletteName(snapshot.paletteName);
        appState.tonalScale = Boolean(snapshot.tonalScale);
        appState.huePreservingGamut = Boolean(snapshot.huePreservingGamut);
        appState.syncPaletteSteps = Boolean(snapshot.syncPaletteSteps);
        synchronizePaletteSteps(appState);
        return true;
    }

    function pushUndoSnapshot(undoStack, redoStack, snapshot) {
        if (!snapshot) return;
        undoStack.push(snapshot);
        if (undoStack.length > MAX_UNDO_HISTORY) undoStack.shift();
        redoStack.length = 0;
    }

    function takeUndoSnapshot(undoStack, redoStack, currentSnapshot) {
        if (undoStack.length === 0) return null;
        redoStack.push(currentSnapshot);
        if (redoStack.length > MAX_UNDO_HISTORY) redoStack.shift();
        return undoStack.pop();
    }

    function takeRedoSnapshot(undoStack, redoStack, currentSnapshot) {
        if (redoStack.length === 0) return null;
        undoStack.push(currentSnapshot);
        if (undoStack.length > MAX_UNDO_HISTORY) undoStack.shift();
        return redoStack.pop();
    }

    function reorderPalettes(appState, fromIndex, toIndex) {
        if (fromIndex < 0 || fromIndex >= appState.palettes.length ||
            toIndex < 0 || toIndex >= appState.palettes.length ||
            fromIndex === toIndex) return false;
        const activePalette = appState.palettes[appState.activeIndex];
        const [moved] = appState.palettes.splice(fromIndex, 1);
        appState.palettes.splice(toIndex, 0, moved);
        appState.activeIndex = appState.palettes.indexOf(activePalette);
        return true;
    }

    function parseConfiguration(parsed) {
        let rawPalettes = null;
        let activeIndex = 0;
        if (Array.isArray(parsed)) {
            rawPalettes = parsed;
        } else if (parsed && typeof parsed === 'object') {
            if (Array.isArray(parsed.palettes)) {
                rawPalettes = parsed.palettes;
                if (Number.isInteger(parsed.activeIndex)) activeIndex = parsed.activeIndex;
            } else if (parsed.start || parsed.mid || parsed.end || parsed.stop) {
                rawPalettes = [parsed];
            }
        }
        if (!rawPalettes || rawPalettes.length === 0) {
            throw new Error('No valid palette configurations found in JSON.');
        }
        const palettes = rawPalettes.map(sanitizePaletteConfig);
        return {
            palettes,
            activeIndex: Math.max(0, Math.min(activeIndex, palettes.length - 1)),
            paletteName: getPaletteName(!Array.isArray(parsed) && parsed && parsed.paletteName),
            tonalScale: parsed && typeof parsed.tonalScale === 'boolean' ? parsed.tonalScale : null,
            huePreservingGamut: parsed && typeof parsed.huePreservingGamut === 'boolean' ? parsed.huePreservingGamut : null,
            syncPaletteSteps: parsed && typeof parsed.syncPaletteSteps === 'boolean' ? parsed.syncPaletteSteps : false
        };
    }

    global.AppState = {
        createDefaultPaletteConfig,
        clonePaletteConfig,
        getPaletteName,
        getPaletteDisplayName,
        sanitizePoint,
        sanitizePaletteConfig,
        synchronizePaletteSteps,
        createSessionData,
        restoreSessionState,
        captureSnapshot,
        restoreSnapshot,
        pushUndoSnapshot,
        takeUndoSnapshot,
        takeRedoSnapshot,
        reorderPalettes,
        parseConfiguration
    };
})(globalThis);
