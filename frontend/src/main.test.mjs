import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';
import {transformWithEsbuild} from 'vite';
import {mdiPin, mdiPinOff} from '@mdi/js';

const source = await readFile(new URL('./main.ts', import.meta.url), 'utf8');
const {code} = await transformWithEsbuild(source.replace(/^import .*;\n/gm, ''), 'main.ts');

function setup({fakeClock = false} = {}) {
    const dom = new JSDOM('<div id="app"></div>', {runScripts: 'outside-only', pretendToBeVisual: true});
    const {window} = dom;
    const events = new Map();
    const moves = [];
    const avoidance = [];
    const resizes = [];
    let shows = 0;
    let hides = 0;
    let now = 0;
    let nextTimer = 1;
    const timers = new Map();
    if (fakeClock) {
        window.setTimeout = (callback, delay = 0) => {
            const id = nextTimer++;
            timers.set(id, {callback, at: now + delay});
            return id;
        };
        window.clearTimeout = id => timers.delete(id);
    }
    Object.assign(window, {
        mdiPin, mdiPinOff,
        matchMedia: () => ({matches: false}),
        EventsOn: (name, callback) => events.set(name, callback),
        HideOverlay: async () => { hides++; },
        ResizeOverlay: async height => resizes.push({height, offset: 0}),
        ResizeHistoryOverlay: async (height, offset) => resizes.push({height, offset}),
        HistorySpaceAbove: async () => 201,
        SetPinnedOverlay: async (...args) => moves.push(args),
        SetPinnedAvoidance: async enabled => avoidance.push(enabled),
        ShowOverlay: async () => { shows++; events.get('overlay:show')(); },
    });
    vm.runInContext(code, dom.getInternalVMContext());
    events.get('overlay:show')();
    return {window, events, moves, avoidance, resizes, shows: () => shows, hides: () => hides,
        advance(ms) {
            const target = now + ms;
            while (true) {
                const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
                if (!next || next[1].at > target) break;
                now = next[1].at;
                timers.delete(next[0]);
                next[1].callback();
            }
            now = target;
        },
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

function send(ui, text) {
    ui.input.value = text;
    ui.composer.dispatchEvent(new ui.window.Event('submit', {cancelable: true}));
}

function arrow(ui, key, options = {}) {
    const event = new ui.window.KeyboardEvent('keydown', {key, bubbles: true, cancelable: true, ...options});
    ui.input.dispatchEvent(event);
    return event;
}

function stack(ui) {
    return [...ui.window.document.querySelectorAll('.history-message')].map(element => element.textContent);
}

test('history resizes upward by the measured stack offset and restores ordinary positioning', async () => {
    const ui = setup();
    try {
        const overlay = ui.window.document.querySelector('.overlay');
        Object.defineProperty(overlay, 'offsetTop', {get: () => 2});
        Object.defineProperty(overlay, 'scrollHeight', {get: () => 130});
        Object.defineProperty(ui.composer, 'offsetTop', {
            get: () => stack(ui).length > 0 ? 72 : 2,
        });
        send(ui, 'First');
        send(ui, 'Second');
        arrow(ui, 'ArrowUp');
        arrow(ui, 'ArrowUp');
        await new Promise(resolve => setTimeout(resolve, 40));
        assert.deepEqual(ui.resizes.at(-1), {height: 134, offset: 70});
        assert.equal(overlay.style.getPropertyValue('--history-space-above'), '201px');
        assert.equal(ui.window.document.activeElement, ui.input);
        arrow(ui, 'ArrowDown');
        arrow(ui, 'ArrowDown');
        await new Promise(resolve => setTimeout(resolve, 40));
        assert.deepEqual(ui.resizes.at(-1), {height: 134, offset: 0});
    } finally { ui.close(); }
});

test('history starts in the main editor, grows newest-first, and restores the draft', () => {
    const ui = setup();
    try {
        for (const text of ['First', 'Second', 'Third']) send(ui, text);
        ui.input.value = 'Unfinished draft';
        arrow(ui, 'ArrowUp');
        assert.equal(ui.input.value, 'Third');
        assert.deepEqual(stack(ui), []);
        arrow(ui, 'ArrowUp');
        assert.equal(ui.input.value, 'Second');
        assert.deepEqual(stack(ui), ['Third']);
        arrow(ui, 'ArrowUp');
        assert.equal(ui.input.value, 'First');
        assert.deepEqual(stack(ui), ['Third', 'Second']);
        arrow(ui, 'ArrowUp');
        assert.equal(ui.input.value, 'First');
        arrow(ui, 'ArrowDown');
        assert.equal(ui.input.value, 'Second');
        assert.deepEqual(stack(ui), ['Third']);
        arrow(ui, 'ArrowDown');
        arrow(ui, 'ArrowDown');
        assert.equal(ui.input.value, 'Unfinished draft');
        assert.deepEqual(stack(ui), []);
        assert.equal(ui.window.document.querySelector('.history-stack').hidden, true);
        assert.equal(ui.window.document.activeElement, ui.input);
    } finally { ui.close(); }
});

test('history retains 50 sends and scrolls through a maximum of five read-only cards', () => {
    const ui = setup();
    try {
        for (let i = 1; i <= 55; i++) send(ui, `Message ${i}`);
        for (let i = 0; i < 6; i++) arrow(ui, 'ArrowUp');
        assert.equal(ui.input.value, 'Message 50');
        assert.deepEqual(stack(ui), ['Message 55', 'Message 54', 'Message 53', 'Message 52', 'Message 51']);
        arrow(ui, 'ArrowUp');
        assert.equal(ui.input.value, 'Message 49');
        assert.deepEqual(stack(ui), ['Message 54', 'Message 53', 'Message 52', 'Message 51', 'Message 50']);
        for (let i = 0; i < 60; i++) arrow(ui, 'ArrowUp');
        assert.equal(ui.input.value, 'Message 6');
        assert.equal(stack(ui).length, 5);
        const history = ui.window.document.querySelector('.history-stack');
        assert.equal(history.querySelector('input, textarea, button, [contenteditable], [tabindex]'), null);
        const event = new ui.window.Event('pointerdown', {bubbles: true, cancelable: true});
        history.firstElementChild.dispatchEvent(event);
        assert.equal(event.defaultPrevented, true);
        assert.equal(ui.window.document.activeElement, ui.input);
    } finally { ui.close(); }
});

test('recalled text can be edited and resent; dismissing keeps session history', () => {
    const ui = setup();
    try {
        send(ui, 'Original\nmessage');
        arrow(ui, 'ArrowUp');
        ui.input.value += ' edited';
        ui.input.dispatchEvent(new ui.window.Event('input'));
        send(ui, ui.input.value);
        assert.deepEqual(stack(ui), []);
        assert.equal(ui.input.value, '');
        arrow(ui, 'ArrowUp');
        assert.equal(ui.input.value, 'Original\nmessage edited');
        ui.input.dispatchEvent(new ui.window.KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
        assert.deepEqual(stack(ui), []);
        ui.events.get('overlay:show')();
        arrow(ui, 'ArrowUp');
        assert.equal(ui.input.value, 'Original\nmessage edited');
        arrow(ui, 'ArrowUp');
        assert.equal(ui.input.value, 'Original\nmessage');
    } finally { ui.close(); }
});

test('history ignores pinned mode, modified arrows, composition and an empty history', () => {
    const ui = setup();
    try {
        arrow(ui, 'ArrowUp');
        assert.equal(ui.input.value, '');
        send(ui, 'Normal');
        ui.input.value = 'Draft';
        for (const options of [{shiftKey: true}, {ctrlKey: true}, {altKey: true}, {metaKey: true}, {isComposing: true}]) {
            assert.equal(arrow(ui, 'ArrowUp', options).defaultPrevented, false);
            assert.equal(ui.input.value, 'Draft');
        }
        ui.pin.click();
        ui.events.get('overlay:show')();
        ui.input.value = 'Pinned draft';
        assert.equal(arrow(ui, 'ArrowUp').defaultPrevented, false);
        assert.equal(ui.input.value, 'Pinned draft');
        assert.deepEqual(stack(ui), []);
    } finally { ui.close(); }
});

test('browsing cancels message fades and idle dismissal; returning to an empty present re-enables it', () => {
    const ui = setup({fakeClock: true});
    try {
        send(ui, 'One');
        send(ui, 'Two');
        arrow(ui, 'ArrowUp');
        arrow(ui, 'ArrowUp');
        ui.advance(20000);
        assert.equal(ui.hides(), 0);
        assert.equal(ui.input.value, 'One');
        assert.deepEqual(stack(ui), ['Two']);
        arrow(ui, 'ArrowDown');
        arrow(ui, 'ArrowDown');
        ui.advance(5000);
        assert.equal(ui.hides(), 1);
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
