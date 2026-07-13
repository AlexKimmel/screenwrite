#import <Cocoa/Cocoa.h>

extern void screenwriteMenubarShow(void);
extern void screenwriteMenubarQuit(void);

static NSStatusItem *screenwriteStatusItem;
static id screenwriteStatusTarget;

@interface ScreenwriteStatusTarget : NSObject
- (void)showScreenwrite:(id)sender;
- (void)quitScreenwrite:(id)sender;
@end

@implementation ScreenwriteStatusTarget
- (void)showScreenwrite:(id)sender {
    screenwriteMenubarShow();
}

- (void)quitScreenwrite:(id)sender {
    screenwriteMenubarQuit();
}
@end

static NSImage *screenwriteStatusImage(void) {
    if (@available(macOS 11.0, *)) {
        NSImage *image = [NSImage imageWithSystemSymbolName:@"text.bubble"
                                  accessibilityDescription:@"Screenwrite"];
        if (image != nil) {
            image.template = YES;
            return image;
        }
    }

    NSImage *image = [[NSImage alloc] initWithSize:NSMakeSize(18.0, 18.0)];
    [image lockFocus];
    [[NSColor blackColor] setStroke];

    NSBezierPath *bubble = [NSBezierPath bezierPathWithRoundedRect:NSMakeRect(2.5, 4.0, 13.0, 10.0)
                                                           xRadius:2.5
                                                           yRadius:2.5];
    bubble.lineWidth = 1.6;
    [bubble stroke];

    NSBezierPath *textLine = [NSBezierPath bezierPath];
    [textLine moveToPoint:NSMakePoint(5.5, 9.0)];
    [textLine lineToPoint:NSMakePoint(12.5, 9.0)];
    textLine.lineWidth = 1.6;
    [textLine stroke];

    [image unlockFocus];
    image.template = YES;
    return image;
}

void screenwrite_menubar_start(void) {
    dispatch_async(dispatch_get_main_queue(), ^{
        @autoreleasepool {
            if (screenwriteStatusItem != nil) {
                return;
            }

            screenwriteStatusTarget = [[ScreenwriteStatusTarget alloc] init];
            screenwriteStatusItem = [[NSStatusBar systemStatusBar]
                statusItemWithLength:NSSquareStatusItemLength];
            screenwriteStatusItem.button.image = screenwriteStatusImage();
            screenwriteStatusItem.button.imagePosition = NSImageOnly;
            screenwriteStatusItem.button.toolTip = @"Screenwrite";

            NSMenu *menu = [[NSMenu alloc] initWithTitle:@"Screenwrite"];
            NSMenuItem *showItem = [[NSMenuItem alloc]
                initWithTitle:@"Show Screenwrite"
                       action:@selector(showScreenwrite:)
                keyEquivalent:@""];
            showItem.target = screenwriteStatusTarget;
            [menu addItem:showItem];
            [menu addItem:[NSMenuItem separatorItem]];

            NSMenuItem *quitItem = [[NSMenuItem alloc]
                initWithTitle:@"Quit Screenwrite"
                       action:@selector(quitScreenwrite:)
                keyEquivalent:@"q"];
            quitItem.target = screenwriteStatusTarget;
            [menu addItem:quitItem];

            screenwriteStatusItem.menu = menu;
        }
    });
}

void screenwrite_menubar_stop(void) {
    dispatch_async(dispatch_get_main_queue(), ^{
        @autoreleasepool {
            if (screenwriteStatusItem == nil) {
                return;
            }
            [[NSStatusBar systemStatusBar] removeStatusItem:screenwriteStatusItem];
            screenwriteStatusItem = nil;
            screenwriteStatusTarget = nil;
        }
    });
}
