# Screenwrite

Screenwrite is a small, local desktop overlay for displaying short messages to
people nearby. It keeps no history, sends no network requests, and stores no
message text. The window remains hidden until its global shortcut is pressed.

## Shortcuts

| Platform | Default shortcut | Implementation |
| --- | --- | --- |
| macOS | `Option+Space` | Carbon `RegisterEventHotKey` |
| Windows | `Ctrl+Alt+Space` | Win32 `RegisterHotKey` |
| Linux | `Ctrl+Alt+Space` | X11 `XGrabKey` |

Press `Enter` to submit, `Shift+Enter` for a line break, and `Escape` to hide.
Submitting blank text also hides the overlay. Messages are limited to 300
characters and disappear automatically. An untouched empty overlay closes
after five seconds.

On macOS, Screenwrite runs as a menu-bar application and stays out of the
Dock. Click its menu-bar icon to show the overlay or quit the application.

The shortcut constants are intentionally close to the native registration
calls in [`shortcut/`](shortcut/). Change `optionKey`/`kVK_Space` in
`shortcut_darwin.c`, or the modifier and key constants near the top of the
Windows and Linux implementations.

## Development

Prerequisites:

- Go 1.23 or newer
- Wails CLI 2.12 (`go install github.com/wailsapp/wails/v2/cmd/wails@v2.12.0`)
- Node.js 20.19 or newer and npm
- The normal [Wails platform dependencies](https://wails.io/docs/gettingstarted/installation)
- Linux only: X11 development headers (`libx11-dev` on Debian/Ubuntu)

Install the frontend tool and run in development mode:

```sh
cd frontend
npm install
cd ..
wails dev
```

The app starts hidden. Use the platform shortcut to reveal it. If registration
fails because another application owns that shortcut, Screenwrite logs the
error and opens the overlay once so it is still testable.

Build a production application with:

```sh
wails build
```

The result is written to `build/bin/`. macOS builds use `LSUIElement` to stay
out of the Dock. Windows hides the taskbar entry while the window is hidden.
Linux global shortcuts work under X11; Wayland intentionally prevents this
style of application-wide key grab, so native Wayland support would require a
desktop-portal implementation.

## Structure

```text
.
├── app.go                    Window lifecycle and positioning
├── main.go                   Wails application options
├── menubar/                  Native macOS status-item bridge
├── shortcut/                 Native global-shortcut implementations
├── frontend/
│   ├── index.html
│   └── src/
│       ├── main.ts           Input, transient messages, and timers
│       └── style.css         Black-and-white layout and animation
└── build/                    Wails packaging metadata
```

The frontend sends only resize and hide commands to Go. Message content stays
inside the webview's transient DOM and is removed when its animation ends or
the overlay is dismissed.
