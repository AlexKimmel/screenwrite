#include <X11/Xlib.h>
#include <X11/keysym.h>
#include <poll.h>
#include <stdint.h>
#include <stdlib.h>
#include <unistd.h>

typedef struct {
    Display *display;
    Window root;
    int keycode;
    int stop_pipe[2];
} ScreenwriteHotkey;

static int x11_error = 0;

static int capture_x11_error(Display *display, XErrorEvent *event) {
    x11_error = event->error_code;
    return 0;
}

void *screenwrite_register_hotkey(void) {
    XInitThreads();
    ScreenwriteHotkey *hotkey = calloc(1, sizeof(ScreenwriteHotkey));
    if (hotkey == NULL) {
        return NULL;
    }

    hotkey->display = XOpenDisplay(NULL);
    if (hotkey->display == NULL || pipe(hotkey->stop_pipe) != 0) {
        if (hotkey->display != NULL) XCloseDisplay(hotkey->display);
        free(hotkey);
        return NULL;
    }

    hotkey->root = DefaultRootWindow(hotkey->display);
    hotkey->keycode = XKeysymToKeycode(hotkey->display, XK_space);
    unsigned int base = ControlMask | Mod1Mask;
    unsigned int ignored[] = {0, LockMask, Mod2Mask, LockMask | Mod2Mask};

    x11_error = 0;
    XErrorHandler previous = XSetErrorHandler(capture_x11_error);
    for (int i = 0; i < 4; i++) {
        XGrabKey(hotkey->display, hotkey->keycode, base | ignored[i],
                 hotkey->root, False, GrabModeAsync, GrabModeAsync);
    }
    XSync(hotkey->display, False);
    XSetErrorHandler(previous);

    if (x11_error != 0) {
        XCloseDisplay(hotkey->display);
        close(hotkey->stop_pipe[0]);
        close(hotkey->stop_pipe[1]);
        free(hotkey);
        return NULL;
    }
    return hotkey;
}

int screenwrite_wait_hotkey(void *handle) {
    ScreenwriteHotkey *hotkey = handle;
    struct pollfd descriptors[2] = {
        {ConnectionNumber(hotkey->display), POLLIN, 0},
        {hotkey->stop_pipe[0], POLLIN, 0},
    };

    if (poll(descriptors, 2, -1) <= 0) {
        return -1;
    }
    if (descriptors[1].revents & POLLIN) {
        return -1;
    }

    while (XPending(hotkey->display) > 0) {
        XEvent event;
        XNextEvent(hotkey->display, &event);
        if (event.type == KeyPress && event.xkey.keycode == hotkey->keycode) {
            return 1;
        }
    }
    return 0;
}

void screenwrite_stop_hotkey(void *handle) {
    ScreenwriteHotkey *hotkey = handle;
    const char stop = 1;
    (void)write(hotkey->stop_pipe[1], &stop, 1);
}

void screenwrite_free_hotkey(void *handle) {
    ScreenwriteHotkey *hotkey = handle;
    unsigned int base = ControlMask | Mod1Mask;
    unsigned int ignored[] = {0, LockMask, Mod2Mask, LockMask | Mod2Mask};
    for (int i = 0; i < 4; i++) {
        XUngrabKey(hotkey->display, hotkey->keycode, base | ignored[i], hotkey->root);
    }
    XCloseDisplay(hotkey->display);
    close(hotkey->stop_pipe[0]);
    close(hotkey->stop_pipe[1]);
    free(hotkey);
}
