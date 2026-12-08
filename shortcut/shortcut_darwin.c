#include <Carbon/Carbon.h>

extern void screenwriteHotkeyPressed(void);
extern void screenwritePinHotkeyPressed(void);

static EventHotKeyRef hotkey_ref = NULL;
static EventHotKeyRef pin_hotkey_ref = NULL;
static EventHandlerRef handler_ref = NULL;

static OSStatus hotkey_handler(EventHandlerCallRef next_handler,
                               EventRef event,
                               void *user_data) {
    EventHotKeyID hotkey_id;
    OSStatus status = GetEventParameter(event, kEventParamDirectObject,
                                        typeEventHotKeyID, NULL,
                                        sizeof(hotkey_id), NULL, &hotkey_id);
    if (status == noErr && hotkey_id.signature == 'SCWR' && hotkey_id.id == 1) {
        screenwriteHotkeyPressed();
    }
    if (status == noErr && hotkey_id.signature == 'SCWR' && hotkey_id.id == 2) {
        screenwritePinHotkeyPressed();
    }
    return noErr;
}

int screenwrite_register_hotkey(void) {
    if (hotkey_ref != NULL) {
        return noErr;
    }

    EventTypeSpec event_type = {kEventClassKeyboard, kEventHotKeyPressed};
    OSStatus status = InstallApplicationEventHandler(
        hotkey_handler, 1, &event_type, NULL, &handler_ref);
    if (status != noErr) {
        return (int)status;
    }

    EventHotKeyID hotkey_id = {'SCWR', 1};
    // Change optionKey or kVK_Space here to choose a different shortcut.
    status = RegisterEventHotKey(kVK_Space, optionKey, hotkey_id,
                                 GetApplicationEventTarget(), 0, &hotkey_ref);
    if (status == noErr) {
        EventHotKeyID pin_id = {'SCWR', 2};
        status = RegisterEventHotKey(kVK_ANSI_M, optionKey | shiftKey, pin_id,
                                    GetApplicationEventTarget(), 0, &pin_hotkey_ref);
    }
    if (status != noErr) {
        if (hotkey_ref != NULL) { UnregisterEventHotKey(hotkey_ref); hotkey_ref = NULL; }
        RemoveEventHandler(handler_ref);
        handler_ref = NULL;
    }
    return (int)status;
}

void screenwrite_unregister_hotkey(void) {
    if (pin_hotkey_ref != NULL) {
        UnregisterEventHotKey(pin_hotkey_ref);
        pin_hotkey_ref = NULL;
    }
    if (hotkey_ref != NULL) {
        UnregisterEventHotKey(hotkey_ref);
        hotkey_ref = NULL;
    }
    if (handler_ref != NULL) {
        RemoveEventHandler(handler_ref);
        handler_ref = NULL;
    }
}
