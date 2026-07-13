import './style.css';

import {HideOverlay, ResizeOverlay} from '../wailsjs/go/main/App';
import {EventsOn} from '../wailsjs/runtime/runtime';

const MESSAGE_HOLD_MS = 2400;
const MESSAGE_FADE_MS = 1200;
const EMPTY_DISMISS_MS = 5000;
const BASE_HEIGHT = 86;

type MessageRecord = {
    element: HTMLDivElement;
    fadeTimer: number;
    removeTimer: number;
};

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

function updateEmptyDismissTimer(): void {
    window.clearTimeout(emptyDismissTimer);
    emptyDismissTimer = 0;

    if (overlayVisible && input.value.trim() === '' && activeMessages.size === 0) {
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
    overlayVisible = true;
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
    window.cancelAnimationFrame(resizeFrame);
    resizeFrame = window.requestAnimationFrame(() => {
        const height = Math.max(BASE_HEIGHT, Math.ceil(overlay.scrollHeight + 4));
        ResizeOverlay(height).catch(console.error);
    });
}

function clearMessages(): void {
    for (const record of activeMessages.values()) {
        window.clearTimeout(record.fadeTimer);
        window.clearTimeout(record.removeTimer);
        record.element.remove();
    }
    activeMessages.clear();
}

function dismissOverlay(): void {
    if (!overlayVisible) return;

    overlayVisible = false;
    window.clearTimeout(emptyDismissTimer);
    emptyDismissTimer = 0;
    clearMessages();
    input.value = '';
    resizeInput();
    ResizeOverlay(BASE_HEIGHT).catch(console.error);
    HideOverlay().catch(console.error);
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

    if (activeMessages.size === 0 && input.value.trim() === '') {
        dismissOverlay();
    }
}

function submitMessage(text: string): void {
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
    messages.prepend(wrapper);

    animateExistingMessages(previousTops);
    resizeWindow();

    const fadeTimer = window.setTimeout(() => {
        wrapper.classList.add('leaving');
    }, MESSAGE_HOLD_MS);
    const removeTimer = window.setTimeout(() => {
        removeMessage(id);
    }, MESSAGE_HOLD_MS + MESSAGE_FADE_MS);

    activeMessages.set(id, {element: wrapper, fadeTimer, removeTimer});
}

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
EventsOn('overlay:shortcut-error', (message: string) => {
    console.error(`Global shortcut unavailable: ${message}`);
});
