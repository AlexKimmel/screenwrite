import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';
import {transformWithEsbuild} from 'vite';
import {mdiPin, mdiPinOff} from '@mdi/js';

const source = await readFile(new URL('./main.ts', import.meta.url), 'utf8');
const {code} = await transformWithEsbuild(source.replace(/^import .*;\n/gm, ''), 'main.ts');

function setup() {
    const dom = new JSDOM('<div id="app"></div>', {runScripts: 'outside-only', pretendToBeVisual: true});
    const {window} = dom;
    const events = new Map();
    const moves = [];
    const avoidance = [];
    let shows = 0;
    Object.assign(window, {
        mdiPin, mdiPinOff,
        matchMedia: () => ({matches: false}),
        EventsOn: (name, callback) => events.set(name, callback),
        HideOverlay: async () => {},
        ResizeOverlay: async () => {},
        SetPinnedOverlay: async (...args) => moves.push(args),
        SetPinnedAvoidance: async enabled => avoidance.push(enabled),
        ShowOverlay: async () => { shows++; events.get('overlay:show')(); },
    });
    vm.runInContext(code, dom.getInternalVMContext());
    events.get('overlay:show')();
    return {window, events, moves, avoidance, shows: () => shows,
        input: window.document.querySelector('textarea'),
        composer: window.document.querySelector('.composer'),
        pin: window.document.querySelector('.composer .pin-button'),
        close: () => window.close()};
}

test('pinning requests a corner move and uses the MDI unpin icon', async () => {
    const ui = setup();
    try {
        ui.input.value = 'Keep this note';
        ui.pin.click();
        await new Promise(setImmediate);
        assert.equal(ui.moves.at(-1)[0], true);
        assert.equal(ui.composer.hidden, true);
        assert.equal(ui.window.document.querySelector('.message path').getAttribute('d'), mdiPinOff);
        assert.equal(ui.avoidance.at(-1), true);
    } finally { ui.close(); }
});

test('unpinning restores editable text, native focus and normal positioning', async () => {
    const ui = setup();
    try {
        ui.input.value = 'Edit me';
        ui.pin.click();
        await new Promise(setImmediate);
        ui.window.document.querySelector('.message .pin-button').click();
        await new Promise(resolve => setTimeout(resolve, 100));
        assert.equal(ui.composer.hidden, false);
        assert.equal(ui.input.value, 'Edit me');
        assert.equal(ui.window.document.activeElement, ui.input);
        assert.equal(ui.shows(), 1);
        assert.equal(ui.moves.at(-1)[0], false);
        assert.equal(ui.avoidance.at(-1), false);
        assert.equal(ui.window.document.querySelector('.message'), null);
        ui.input.value += ' again';
        ui.composer.dispatchEvent(new ui.window.Event('submit', {cancelable: true}));
        assert.equal(ui.window.document.querySelector('.bubble').textContent, 'Edit me again');
    } finally { ui.close(); }
});

test('unpinning preserves a draft and other pinned notes', async () => {
    const ui = setup();
    try {
        ui.input.value = 'First';
        ui.pin.click();
        ui.events.get('overlay:show')();
        ui.input.value = 'Second';
        ui.pin.click();
        await new Promise(setImmediate);
        ui.events.get('overlay:show')();
        ui.input.value = 'Draft';
        ui.window.document.querySelector('.message .pin-button').click();
        await new Promise(setImmediate);
        assert.equal(ui.input.value, 'Draft\nSecond');
        assert.equal(ui.window.document.querySelector('.message.pinned .bubble').textContent, 'First');
        assert.equal(ui.moves.at(-1)[0], true);
    } finally { ui.close(); }
});
