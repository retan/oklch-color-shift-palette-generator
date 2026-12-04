const test = require('node:test');
const assert = require('node:assert/strict');
require('../color-math.js');
require('../app-state.js');

const stateTools = globalThis.AppState;

function createAppState() {
    return {
        palettes: [stateTools.createDefaultPaletteConfig(), stateTools.createDefaultPaletteConfig()],
        activeIndex: 0,
        paletteName: '  My palette  ',
        tonalScale: true,
        huePreservingGamut: false,
        syncPaletteSteps: false
    };
}

test('palette sanitization clamps numbers, wraps hue, bounds steps, and accepts legacy stop keys', () => {
    const palette = stateTools.sanitizePaletteConfig({
        name: '  Test palette  ',
        start: { l: 2, c: 2, h: -721 },
        stop: { l: -1, c: -1, h: 361 },
        handles: { stop_in: { l: 0.7, c: 0.2, h: 45 } },
        locked: { stop: true },
        steps: 99
    });
    assert.equal(palette.name, 'Test palette');
    assert.deepEqual(palette.start, { l: 1, c: 0.4, h: 359 });
    assert.deepEqual(palette.end, { l: 0, c: 0, h: 1 });
    assert.deepEqual(palette.handles.end_in, { l: 0.7, c: 0.2, h: 45 });
    assert.equal(palette.locked.end, true);
    assert.equal(palette.steps, 32);
    assert.deepEqual(stateTools.sanitizePaletteConfig({ steps: 1 }).steps, 3);
});

test('session restore round-trips state and applies synchronized stop counts', () => {
    const source = createAppState();
    source.activeIndex = 1;
    source.paletteName = ' Studio ';
    source.syncPaletteSteps = true;
    source.valueCheck = true;
    source.palettes[0].steps = 4;
    source.palettes[1].steps = 9;
    const sessionData = stateTools.createSessionData(source);
    assert.equal(sessionData.version, stateTools.SESSION_SCHEMA_VERSION);
    assert.equal(Object.hasOwn(sessionData, 'valueCheck'), false);
    const serialized = JSON.stringify(sessionData);
    const target = createAppState();
    target.valueCheck = false;

    assert.equal(stateTools.restoreSessionState(target, JSON.parse(serialized)), true);
    assert.equal(target.activeIndex, 1);
    assert.equal(target.paletteName, 'Studio');
    assert.equal(target.tonalScale, true);
    assert.equal(target.syncPaletteSteps, true);
    assert.deepEqual(target.palettes.map(palette => palette.steps), [9, 9]);
    assert.equal(target.valueCheck, false);
    assert.notEqual(target.palettes[0], source.palettes[0]);
    assert.throws(() => stateTools.restoreSessionState(target, { palettes: [] }), /No valid palette configurations/i);
    assert.equal(target.palettes.length, 2);
});

test('session restore migrates version 1 and rejects unsupported versions without partial mutation', () => {
    const target = createAppState();
    target.valueCheck = true;
    const legacy = {
        ...stateTools.createSessionData(createAppState()),
        version: 1,
        valueCheck: false
    };

    assert.equal(stateTools.restoreSessionState(target, legacy), true);
    assert.equal(target.valueCheck, true);
    assert.equal(stateTools.migrateSessionData(legacy).version, stateTools.SESSION_SCHEMA_VERSION);
    const originalPalettes = target.palettes;
    assert.throws(() => stateTools.restoreSessionState(target, { ...legacy, version: 99 }), /unsupported session schema/i);
    assert.equal(target.palettes, originalPalettes);
});

test('snapshot restore and undo/redo history preserve independent palette state', () => {
    const appState = createAppState();
    const before = stateTools.captureSnapshot(appState);
    const undo = [];
    const redo = [];
    stateTools.pushUndoSnapshot(undo, redo, before);
    appState.palettes[0].start.l = 0.7;
    const changed = stateTools.captureSnapshot(appState);

    const previous = stateTools.takeUndoSnapshot(undo, redo, changed);
    assert.equal(stateTools.restoreSnapshot(appState, previous), true);
    assert.equal(appState.palettes[0].start.l, 0.2);
    const next = stateTools.takeRedoSnapshot(undo, redo, stateTools.captureSnapshot(appState));
    assert.equal(stateTools.restoreSnapshot(appState, next), true);
    assert.equal(appState.palettes[0].start.l, 0.7);
    const undoAgain = stateTools.takeUndoSnapshot(undo, redo, stateTools.captureSnapshot(appState));
    assert.equal(undoAgain.palettes[0].start.l, 0.2);
});

test('undo history is capped and a new snapshot clears redo history', () => {
    const undo = [];
    const redo = [{ marker: 'stale' }];
    for (let i = 0; i < 55; i++) {
        stateTools.pushUndoSnapshot(undo, redo, { marker: i });
    }
    assert.equal(undo.length, 50);
    assert.equal(undo[0].marker, 5);
    assert.deepEqual(redo, []);
});

test('reordering retains the active palette by identity and synchronized steps follow it', () => {
    const appState = createAppState();
    appState.palettes.push(stateTools.createDefaultPaletteConfig());
    appState.palettes[1].name = 'Active';
    appState.palettes.forEach(palette => {
        palette.steps = 11;
    });
    appState.activeIndex = 1;
    appState.syncPaletteSteps = true;

    assert.equal(stateTools.reorderPalettes(appState, 1, 0), true);
    assert.equal(appState.activeIndex, 0);
    assert.equal(appState.palettes[appState.activeIndex].name, 'Active');
    assert.deepEqual(appState.palettes.map(palette => palette.steps), [11, 11, 11]);
    assert.equal(stateTools.reorderPalettes(appState, 0, 0), false);

    appState.syncPaletteSteps = false;
    appState.palettes[1].steps = 7;
    stateTools.synchronizePaletteSteps(appState);
    assert.deepEqual(appState.palettes.map(palette => palette.steps), [11, 7, 11]);
    appState.syncPaletteSteps = true;
    appState.palettes[appState.activeIndex].steps = 7;
    stateTools.synchronizePaletteSteps(appState);
    assert.deepEqual(appState.palettes.map(palette => palette.steps), [7, 7, 7]);
});

test('configuration JSON sanitizes imported palettes and rejects empty payloads', () => {
    const source = createAppState();
    source.palettes[0].name = 'Ocean';
    const exported = stateTools.createSessionData(source);
    const serialized = JSON.stringify(exported);
    assert.equal(JSON.parse(serialized).version, stateTools.SESSION_SCHEMA_VERSION);
    const imported = stateTools.parseConfiguration(JSON.parse(serialized));
    assert.equal(imported.paletteName, 'My palette');
    assert.equal(imported.palettes[0].name, 'Ocean');
    assert.equal(imported.palettes.length, 2);
    assert.throws(() => stateTools.parseConfiguration({}), /No valid palette configurations/);
    assert.throws(
        () => stateTools.parseConfiguration({ ...exported, version: stateTools.SESSION_SCHEMA_VERSION + 1 }),
        /unsupported session schema version/i
    );
});

test('configuration import bounds palette counts and rejects invalid nested data', () => {
    const palette = stateTools.createDefaultPaletteConfig();
    assert.equal(stateTools.parseConfiguration([palette]).palettes.length, 1);
    const boundedPalette = stateTools.parseConfiguration([{
        name: 'A'.repeat(60),
        start: { l: 2, c: 1, h: -721 }
    }]).palettes[0];
    assert.equal(boundedPalette.name.length, 48);
    assert.deepEqual(boundedPalette.start, { l: 1, c: globalThis.ColorMath.MAX_C, h: 359 });
    assert.throws(
        () => stateTools.parseConfiguration(Array.from({ length: stateTools.MAX_PALETTES + 1 }, () => palette)),
        /maximum of 32 palettes/
    );
    assert.throws(
        () => stateTools.parseConfiguration({ version: 2, palettes: [{ start: { l: '0.5' } }] }),
        /finite number/
    );
    assert.throws(
        () => stateTools.parseConfiguration([{ start: { l: 0.5, unexpected: true } }]),
        /unsupported field/
    );
    assert.throws(
        () => stateTools.parseConfiguration([{ start: { l: 0.5 }, steps: true }]),
        /steps must be an integer/
    );
});
