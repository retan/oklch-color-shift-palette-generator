(function (global) {
    const DEFAULT_PALETTE_NAME = 'OKlch Color Shift';
    const MAX_C = global.ColorMath.MAX_C;
    const MAX_UNDO_HISTORY = 50;
    const SESSION_SCHEMA_VERSION = 2;
    const MAX_PALETTES = 32;
    const MAX_CONFIGURATION_BYTES = 1024 * 1024;
    const SESSION_FIELDS = [
        'version', 'activeIndex', 'paletteName', 'tonalScale',
        'huePreservingGamut', 'syncPaletteSteps', 'palettes'
    ];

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

    function assertObject(value, label) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
            throw new Error(`${label} must be an object.`);
        }
    }

    function assertAllowedKeys(value, allowedKeys, label) {
        for (const key of Object.keys(value)) {
            if (!allowedKeys.includes(key)) {
                throw new Error(`${label} contains an unsupported field: ${key}.`);
            }
        }
    }

    function validatePoint(point, label) {
        if (point === undefined) return;
        assertObject(point, label);
        assertAllowedKeys(point, ['l', 'c', 'h'], label);
        for (const key of ['l', 'c', 'h']) {
            if (point[key] !== undefined &&
                (typeof point[key] !== 'number' || !Number.isFinite(point[key]))) {
                throw new Error(`${label}.${key} must be a finite number.`);
            }
        }
    }

    function validatePaletteConfig(raw, index) {
        const label = `Palette ${index + 1}`;
        assertObject(raw, label);
        assertAllowedKeys(raw, [
            'name', 'start', 'mid', 'end', 'stop', 'handles',
            'handlesLinked', 'locked', 'steps', 'paletteName',
            'tonalScale', 'huePreservingGamut', 'syncPaletteSteps'
        ], label);
        if (![raw.start, raw.mid, raw.end, raw.stop].some(point => point !== undefined)) {
            throw new Error(`${label} has no color stops.`);
        }
        if (raw.name !== undefined && typeof raw.name !== 'string') {
            throw new Error(`${label} name must be text.`);
        }
        for (const key of ['start', 'mid', 'end', 'stop']) {
            validatePoint(raw[key], `${label}.${key}`);
        }
        if (raw.handles !== undefined) {
            assertObject(raw.handles, `${label}.handles`);
            assertAllowedKeys(raw.handles, ['start_out', 'm_in', 'm_out', 'end_in', 'stop_in'], `${label}.handles`);
            for (const key of ['start_out', 'm_in', 'm_out', 'end_in', 'stop_in']) {
                validatePoint(raw.handles[key], `${label}.handles.${key}`);
            }
        }
        if (raw.locked !== undefined) {
            assertObject(raw.locked, `${label}.locked`);
            assertAllowedKeys(raw.locked, ['start', 'mid', 'end', 'stop'], `${label}.locked`);
            for (const key of ['start', 'mid', 'end', 'stop']) {
                if (raw.locked[key] !== undefined && typeof raw.locked[key] !== 'boolean') {
                    throw new Error(`${label}.locked.${key} must be a boolean.`);
                }
            }
        }
        if (raw.handlesLinked !== undefined && typeof raw.handlesLinked !== 'boolean') {
            throw new Error(`${label}.handlesLinked must be a boolean.`);
        }
        if (raw.steps !== undefined) {
            const validSteps = typeof raw.steps === 'number'
                ? Number.isInteger(raw.steps)
                : typeof raw.steps === 'string' && /^[+-]?\d+$/.test(raw.steps.trim());
            if (!validSteps) {
                throw new Error(`${label}.steps must be an integer.`);
            }
        }
        if (raw.paletteName !== undefined && typeof raw.paletteName !== 'string') {
            throw new Error(`${label}.paletteName must be text.`);
        }
        for (const key of ['tonalScale', 'huePreservingGamut', 'syncPaletteSteps']) {
            if (raw[key] !== undefined && typeof raw[key] !== 'boolean') {
                throw new Error(`${label}.${key} must be a boolean.`);
            }
        }
    }

    function normalizePalettes(rawPalettes) {
        if (!Array.isArray(rawPalettes) || rawPalettes.length === 0) {
            throw new Error('No valid palette configurations found in JSON.');
        }
        if (rawPalettes.length > MAX_PALETTES) {
            throw new Error(`A maximum of ${MAX_PALETTES} palettes can be imported.`);
        }
        return rawPalettes.map((palette, index) => {
            validatePaletteConfig(palette, index);
            return sanitizePaletteConfig(palette);
        });
    }

    function migrateSessionData(parsed) {
        assertObject(parsed, 'Session data');
        const version = parsed.version === undefined ? 0 : parsed.version;
        if (!Number.isInteger(version) || version < 0 || version > SESSION_SCHEMA_VERSION) {
            throw new Error(`Unsupported session schema version: ${String(version)}.`);
        }
        if (version === SESSION_SCHEMA_VERSION) return parsed;

        const { valueCheck, ...legacyFields } = parsed;
        return { ...legacyFields, version: SESSION_SCHEMA_VERSION };
    }

    function parseSessionData(parsed) {
        const migrated = migrateSessionData(parsed);
        assertAllowedKeys(migrated, SESSION_FIELDS, 'Session data');
        if (!Array.isArray(migrated.palettes)) {
            throw new Error('Session data must contain a palette list.');
        }
        if (migrated.activeIndex !== undefined && !Number.isInteger(migrated.activeIndex)) {
            throw new Error('Session activeIndex must be an integer.');
        }
        if (migrated.paletteName !== undefined && typeof migrated.paletteName !== 'string') {
            throw new Error('Session paletteName must be text.');
        }
        for (const key of ['tonalScale', 'huePreservingGamut', 'syncPaletteSteps']) {
            if (migrated[key] !== undefined && typeof migrated[key] !== 'boolean') {
                throw new Error(`Session ${key} must be a boolean.`);
            }
        }
        return {
            palettes: normalizePalettes(migrated.palettes),
            activeIndex: migrated.activeIndex === undefined ? 0 : migrated.activeIndex,
            paletteName: getPaletteName(migrated.paletteName),
            tonalScale: Boolean(migrated.tonalScale),
            huePreservingGamut: Boolean(migrated.huePreservingGamut),
            syncPaletteSteps: Boolean(migrated.syncPaletteSteps)
        };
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
            version: SESSION_SCHEMA_VERSION,
            activeIndex: appState.activeIndex,
            paletteName: getPaletteName(appState.paletteName),
            tonalScale: appState.tonalScale,
            huePreservingGamut: appState.huePreservingGamut,
            syncPaletteSteps: appState.syncPaletteSteps,
            palettes: appState.palettes.map(clonePaletteConfig)
        };
    }

    function restoreSessionState(appState, parsed) {
        const restored = parseSessionData(parsed);
        appState.palettes = restored.palettes;
        appState.activeIndex = Math.max(0, Math.min(restored.activeIndex, appState.palettes.length - 1));
        appState.paletteName = restored.paletteName;
        appState.tonalScale = restored.tonalScale;
        appState.huePreservingGamut = restored.huePreservingGamut;
        appState.syncPaletteSteps = restored.syncPaletteSteps;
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
        let data;
        let activeIndex = 0;
        if (Array.isArray(parsed)) {
            data = { palettes: normalizePalettes(parsed) };
        } else if (parsed && typeof parsed === 'object') {
            if (parsed.version !== undefined || Array.isArray(parsed.palettes)) {
                data = parseSessionData(parsed);
            } else if (parsed.start || parsed.mid || parsed.end || parsed.stop) {
                data = { palettes: normalizePalettes([parsed]) };
            }
        }
        if (!data) {
            throw new Error('No valid palette configurations found in JSON.');
        }
        const palettes = data.palettes || normalizePalettes(data);
        if (data.activeIndex !== undefined) activeIndex = data.activeIndex;
        return {
            palettes,
            activeIndex: Math.max(0, Math.min(activeIndex, palettes.length - 1)),
            paletteName: data.paletteName === undefined
                ? getPaletteName(!Array.isArray(parsed) && parsed && parsed.paletteName)
                : data.paletteName,
            tonalScale: data.tonalScale === undefined
                ? (parsed && typeof parsed.tonalScale === 'boolean' ? parsed.tonalScale : null)
                : data.tonalScale,
            huePreservingGamut: data.huePreservingGamut === undefined
                ? (parsed && typeof parsed.huePreservingGamut === 'boolean' ? parsed.huePreservingGamut : null)
                : data.huePreservingGamut,
            syncPaletteSteps: data.syncPaletteSteps === undefined
                ? (parsed && typeof parsed.syncPaletteSteps === 'boolean' ? parsed.syncPaletteSteps : false)
                : data.syncPaletteSteps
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
        parseConfiguration,
        migrateSessionData,
        MAX_PALETTES,
        MAX_CONFIGURATION_BYTES,
        SESSION_SCHEMA_VERSION
    };
})(globalThis);
