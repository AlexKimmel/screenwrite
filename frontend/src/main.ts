import './style.css';
import {mdiPin, mdiPinOff} from '@mdi/js';

import {HideOverlay, ShowOverlay, ResizeOverlay, SetPinnedOverlay, SetPinnedAvoidance} from '../wailsjs/go/main/App';
import {EventsOn} from '../wailsjs/runtime/runtime';

const MESSAGE_HOLD_MS = 2400;
const MESSAGE_FADE_MS = 1200;
const EMPTY_DISMISS_MS = 5000;
const BASE_HEIGHT = 86;

type MessageRecord = {
    element: HTMLDivElement;
    fadeTimer: number;
    removeTimer: number;
    pinned: boolean;
};

const pinIcon = (pinned = false) => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${pinned ? mdiPinOff : mdiPin}"/></svg>`;

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
    <main class="overlay" aria-label="Screenwrite message overlay">
        <form class="composer" autocomplete="off">
            <label class="sr-only" for="message-input">Message</label>
            <textarea
                id="message-input"
                aria-label="Message"
                maxlength="300"
                rows="1"
                placeholder="Type a message"
                spellcheck="true"
            ></textarea>
            <button type="button" class="pin-button" aria-label="Pin note" title="Pin note">${pinIcon()}</button>
        </form>
        <section class="messages" aria-live="polite" aria-relevant="additions"></section>
    </main>
`;

const overlay = document.querySelector<HTMLElement>('.overlay')!;
const composer = document.querySelector<HTMLFormElement>('.composer')!;
const input = document.querySelector<HTMLTextAreaElement>('#message-input')!;
const messages = document.querySelector<HTMLElement>('.messages')!;
const activeMessages = new Map<number, MessageRecord>();

let nextMessageID = 1;
let overlayVisible = false;
let resizeFrame = 0;
let emptyDismissTimer = 0;
let moving = false;
let layoutVersion = 0;
const pinButton = composer.querySelector<HTMLButtonElement>('.pin-button')!;
const hasPins = () => [...activeMessages.values()].some(record => record.pinned);
const hasTransientMessages = () => [...activeMessages.values()].some(record => !record.pinned);
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Reveal the control only within a small area around its right-hand target.
window.addEventListener('pointermove', (event) => {
    for (const button of document.querySelectorAll<HTMLButtonElement>('.pin-button')) {
        const rect = button.getBoundingClientRect();
        const distance = Math.hypot(event.clientX - (rect.left + rect.width / 2), event.clientY - (rect.top + rect.height / 2));
        button.classList.toggle('near', distance < 95);
    }
});
document.documentElement.addEventListener('pointerleave', () => {
    document.querySelectorAll('.pin-button.near').forEach(button => button.classList.remove('near'));
});

async function updatePinnedLayout(animate = true): Promise<void> {
    const version = ++layoutVersion;
    const pinned = hasPins();
    overlay.classList.toggle('has-pins', pinned);
    moving = true;
    window.cancelAnimationFrame(resizeFrame);
    try {
        await SetPinnedOverlay(pinned, Math.ceil(overlay.scrollHeight + 4), animate && !reducedMotion());
    } catch (error) {
        console.error(error);
    } finally {
        if (version === layoutVersion) {
            moving = false;
            resizeWindow();
        }
    }
}

function updateEmptyDismissTimer(): void {
    window.clearTimeout(emptyDismissTimer);
    emptyDismissTimer = 0;

    if (overlayVisible && input.value.trim() === '' && !hasTransientMessages()) {
        emptyDismissTimer = window.setTimeout(dismissOverlay, EMPTY_DISMISS_MS);
    }
}

function focusInput(): void {
    const focus = () => {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
    };

    requestAnimationFrame(focus);
    // AppKit posts makeKeyAndOrderFront onto its main thread. A second pass
    // ensures the webview has become key before assigning text focus.
    window.setTimeout(focus, 80);
}

function showOverlay(): void {
    SetPinnedAvoidance(false).catch(console.error);
    overlayVisible = true;
    composer.hidden = false;
    resizeInput();
    resizeWindow();
    composer.classList.remove('opening');
    void composer.offsetWidth;
    composer.classList.add('opening');
    focusInput();
    updateEmptyDismissTimer();
}

function resizeInput(): void {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 120)}px`;
}

function resizeWindow(): void {
    if (moving) return;
    window.cancelAnimationFrame(resizeFrame);
    resizeFrame = window.requestAnimationFrame(() => {
        const height = Math.max(BASE_HEIGHT, Math.ceil(overlay.scrollHeight + 4));
        ResizeOverlay(height).catch(console.error);
    });
}

function clearMessages(): void {
    for (const [id, record] of activeMessages) {
        if (record.pinned) continue;
        activeMessages.delete(id);
        window.clearTimeout(record.fadeTimer);
        window.clearTimeout(record.removeTimer);
        record.element.remove();
    }
}

function dismissOverlay(): void {
    if (!overlayVisible) return;

    overlayVisible = false;
    window.clearTimeout(emptyDismissTimer);
    emptyDismissTimer = 0;
    clearMessages();
    input.value = '';
    resizeInput();
    if (hasPins()) {
        composer.hidden = true;
        SetPinnedAvoidance(true).catch(console.error);
        resizeWindow();
    } else {
        ResizeOverlay(BASE_HEIGHT).catch(console.error);
        HideOverlay().catch(console.error);
    }
}

function animateExistingMessages(previousTops: Map<HTMLElement, number>): void {
    for (const [element, previousTop] of previousTops) {
        const delta = previousTop - element.getBoundingClientRect().top;
        if (delta === 0) continue;

        element.style.transition = 'none';
        element.style.transform = `translateY(${delta}px)`;
        void element.offsetHeight;
        requestAnimationFrame(() => {
            element.style.transition = '';
            element.style.transform = '';
        });
    }
}

function removeMessage(id: number): void {
    const record = activeMessages.get(id);
    if (!record) return;

    record.element.remove();
    activeMessages.delete(id);
    resizeWindow();

    if (!hasTransientMessages() && input.value.trim() === '') {
        if (overlayVisible) dismissOverlay();
        else if (!hasPins()) HideOverlay().catch(console.error);
    }
}

function submitMessage(text: string, pinned = false): void {
    const previousTops = new Map<HTMLElement, number>();
    for (const element of messages.children) {
        previousTops.set(element as HTMLElement, element.getBoundingClientRect().top);
    }

    const id = nextMessageID++;
    const wrapper = document.createElement('div');
    wrapper.className = 'message';

    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    bubble.textContent = text;
    wrapper.append(bubble);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pin-button';
    button.innerHTML = pinIcon(pinned);
    button.setAttribute('aria-label', pinned ? 'Unpin note' : 'Pin note');
    button.title = pinned ? 'Unpin note' : 'Pin note';
    button.setAttribute('aria-pressed', String(pinned));
    button.addEventListener('click', async () => {
        const record = activeMessages.get(id);
        if (!record) return;
        window.clearTimeout(record.fadeTimer);
        window.clearTimeout(record.removeTimer);
        if (record.pinned) {
            // Return the note to the composer, preserving any unfinished draft.
            activeMessages.delete(id);
            wrapper.remove();
            input.value = [input.value, text].filter(Boolean).join('\n');
            showOverlay();
            await updatePinnedLayout();
            await ShowOverlay().catch(console.error);
            return;
        }
        record.pinned = true;
        wrapper.classList.remove('leaving');
        wrapper.classList.toggle('pinned', record.pinned);
        button.setAttribute('aria-label', record.pinned ? 'Unpin note' : 'Pin note');
        button.title = record.pinned ? 'Unpin note' : 'Pin note';
        button.setAttribute('aria-pressed', String(record.pinned));
        button.innerHTML = pinIcon(record.pinned);
        if (record.pinned) dismissOverlay();
        void updatePinnedLayout();
    });
    wrapper.append(button);
    wrapper.classList.toggle('pinned', pinned);
    messages.prepend(wrapper);

    animateExistingMessages(previousTops);
    resizeWindow();

    const record = {element: wrapper, fadeTimer: 0, removeTimer: 0, pinned};
    activeMessages.set(id, record);
    if (!pinned) scheduleFade(id, record);
}

function scheduleFade(id: number, record: MessageRecord): void {
    record.fadeTimer = window.setTimeout(() => record.element.classList.add('leaving'), MESSAGE_HOLD_MS);
    record.removeTimer = window.setTimeout(() => removeMessage(id), MESSAGE_HOLD_MS + MESSAGE_FADE_MS);
}

pinButton.addEventListener('click', () => {
    const text = input.value.trim();
    if (!text) { focusInput(); return; }
    input.value = '';
    resizeInput();
    submitMessage(text, true);
    dismissOverlay();
    void updatePinnedLayout();
});

window.addEventListener('resize', () => { resizeInput(); resizeWindow(); });

composer.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (text === '') {
        dismissOverlay();
        return;
    }

    input.value = '';
    resizeInput();
    submitMessage(text);
    focusInput();
});

input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
        event.preventDefault();
        dismissOverlay();
        return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        composer.requestSubmit();
    }
});

input.addEventListener('input', () => {
    resizeInput();
    resizeWindow();
    updateEmptyDismissTimer();
});

window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
        dismissOverlay();
    }
});

window.addEventListener('blur', dismissOverlay);
window.addEventListener('contextmenu', (event) => event.preventDefault());

EventsOn('overlay:show', showOverlay);

function togglePinMode(): void {
    if (input.value.trim()) {
        pinButton.click();
        return;
    }
    // The newest note is the one just made; toggle it even without focus.
    const newest = messages.querySelector<HTMLButtonElement>('.message .pin-button');
    newest?.click();
}

EventsOn('overlay:toggle-pin', togglePinMode);
// Also support the chord when running the frontend outside the native app.
window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyM' && event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        if (!navigator.platform.startsWith('Mac')) togglePinMode();
    }
});
EventsOn('overlay:shortcut-error', (message: string) => {
    console.error(`Global shortcut unavailable: ${message}`);
});
