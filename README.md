# Screenwrite

Screenwrite is a small, local desktop overlay for displaying short messages to
people nearby. It keeps the last 50 sent messages in memory for the current app
session, sends no network requests, and saves no message text to disk.
The window remains hidden until its global shortcut is pressed.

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

While the unpinned editor is open, press `Arrow Up` to recall the last message
in the main field. Press it again to go back one message at a time, showing up
to five newer messages above the editor, newest first. The editor stays in the
same position as the stack expands upward, scrolling when screen space is limited.
These history cards are
read-only; typing stays in the main field. `Arrow Down` moves toward the present
and restores your unfinished draft at the end. You can edit and resend a recalled
message. History navigation is disabled while any note is pinned. Closing the
overlay clears the displayed stack; quitting the app clears the history.

Move the pointer near the right side of the text field to reveal the pin icon.
Click it to keep a note in a compact rectangle in the upper-right corner.
Pinned notes survive Escape and focus changes; click a note's pin again to
return its text to the editor. The open shortcut is ignored while any note is pinned
and becomes available again after unpinning.
Pins last until released or the app quits and are never saved to disk.

On macOS, `Shift+Option+M` toggles the current note between pinned and normal
mode, even when Screenwrite is unfocused. With text in the composer, it pins
that text; otherwise it toggles the newest note. Pinned notes slide to the
opposite upper corner when the pointer comes within 64 points, keeping them
out of the way. This pauses while the composer is open so you can type normally.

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

The frontend sends only window layout and hide commands to Go. Message content stays
inside the webview, with the last 50 sent messages retained in memory until
the app quits. Displayed transient messages are removed when their animation
ends or the overlay is dismissed.
