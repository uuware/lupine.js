#import "host.h"

// as KeyboardEvent.key
static NSString* nameOfKey(NSEvent* event) {
  NSString* text = event.charactersIgnoringModifiers;
  const unichar c = text.length ? [text characterAtIndex:0] : 0;
  static NSDictionary<NSNumber*, NSString*>* names = @{
    @(NSUpArrowFunctionKey) : @"ArrowUp", @(NSDownArrowFunctionKey) : @"ArrowDown", @(NSLeftArrowFunctionKey) : @"ArrowLeft", @(NSRightArrowFunctionKey) : @"ArrowRight",
    @(NSHomeFunctionKey) : @"Home", @(NSEndFunctionKey) : @"End", @(NSPageUpFunctionKey) : @"PageUp", @(NSPageDownFunctionKey) : @"PageDown", @(NSDeleteFunctionKey) : @"Delete",
    @(13) : @"Enter", @(3) : @"Enter", @(9) : @"Tab", @(25) : @"Tab", @(27) : @"Escape", @(127) : @"Backspace",
  };
  if (c >= NSF1FunctionKey && c <= NSF12FunctionKey) return [NSString stringWithFormat:@"F%d", c - NSF1FunctionKey + 1];
  return names[@(c)] ?: text;
}

// A key that nobody handles doesn't beep: the app may have handled it.
@interface LNWindow : NSWindow
@end
@implementation LNWindow
- (void)noResponderFor:(SEL)selector {
  if (selector != @selector(keyDown:)) [super noResponderFor:selector];
}
- (BOOL)makeFirstResponder:(NSResponder*)responder {
  const BOOL ok = [super makeFirstResponder:responder];
  if (ok) lnFocusMoved(self.firstResponder);
  return ok;
}
@end

@interface AppDelegate : NSObject <NSApplicationDelegate>
@end

@implementation AppDelegate {
  NSWindow* _window;
  std::unique_ptr<lupine::MacHost> _host;
  std::unique_ptr<lupine::Runtime> _runtime;
}

- (void)applicationDidFinishLaunching:(NSNotification*)note {
  NSString* name = [NSBundle.mainBundle objectForInfoDictionaryKey:@"CFBundleName"];
  _window = [[LNWindow alloc] initWithContentRect:NSMakeRect(0, 0, LUPINE_WINDOW)
                                        styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable |
                                                  NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable
                                          backing:NSBackingStoreBuffered
                                            defer:NO];
  _window.title = name;
  _window.releasedWhenClosed = NO;
#if LUPINE_TESTING
  int width, height; // lupine-native test --size
  if (const char* size = getenv("LUPINE_TEST_SIZE"); size && std::sscanf(size, "%dx%d", &width, &height) == 2) [_window setContentSize:NSMakeSize(width, height)];
#endif
  LNView* root = [[LNView alloc] initWithFrame:_window.contentView.bounds];
  _window.contentView = root;
  root.postsFrameChangedNotifications = YES;

  _host = std::make_unique<lupine::MacHost>(root);
  _runtime = std::make_unique<lupine::Runtime>(*_host, (float)_window.backingScaleFactor);
  _host->attach(_runtime.get());

  [NSNotificationCenter.defaultCenter addObserverForName:NSViewFrameDidChangeNotification object:root queue:nil
                                              usingBlock:^(NSNotification*) { [self resize]; }];
  [NSDistributedNotificationCenter.defaultCenter addObserver:self selector:@selector(resize) name:@"AppleInterfaceThemeChangedNotification" object:nil];
  [self resize];
  for (NSNotificationName name in @[ NSApplicationDidHideNotification, NSApplicationDidUnhideNotification, NSWindowDidMiniaturizeNotification, NSWindowDidDeminiaturizeNotification ])
    [NSNotificationCenter.defaultCenter addObserverForName:name object:nil queue:nil usingBlock:^(NSNotification*) {
      if (self->_runtime) self->_runtime->dispatchEvent(0, "appState", std::string(NSApp.hidden || self->_window.miniaturized ? "background" : "active"));
    }];
  [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyDown handler:^(NSEvent* event) {
    [self key:event];
    return event;
  }];

  NSString* path = [NSBundle.mainBundle pathForResource:@"app" ofType:@LUPINE_CODE] ?: [NSBundle.mainBundle pathForResource:@"app" ofType:@"js"];
  NSData* code = path ? [NSData dataWithContentsOfFile:path] : nil;
  if (code) _runtime->run(std::string((const char*)code.bytes, code.length), path.lastPathComponent.UTF8String);
  else _host->log(3, "app.js / app." LUPINE_CODE " not found in the bundle");

  _host->startModules();

  [_window center];
#if !LUPINE_TESTING
  [_window setFrameAutosaveName:@"main"]; // where it was the last time
#endif
  [_window makeKeyAndOrderFront:nil];
  [_window makeFirstResponder:nil]; // not the first text field
  [NSApp activateIgnoringOtherApps:YES];
}

- (void)key:(NSEvent*)event {
  if (event.window != _window || !_runtime) return;
  const NSEventModifierFlags flags = event.modifierFlags;
  const bool control = flags & NSEventModifierFlagControl, command = flags & NSEventModifierFlagCommand;
  NSResponder* focus = _window.firstResponder;
  // what is typed into a field or a page belongs to it; keys that move or leave (arrows up and down, Enter, Tab,
  // Escape, pages) are told also, marked f: a list under a search field, Shift+Enter in a chat
  if ([focus isKindOfClass:NSTextView.class] && ((NSTextView*)focus).hasMarkedText) return;
  NSString* name = nameOfKey(event);
  const bool field = !control && !command && [focus conformsToProtocol:@protocol(NSTextInputClient)];
  static NSSet* told = [NSSet setWithArray:@[ @"ArrowUp", @"ArrowDown", @"Enter", @"Tab", @"Escape", @"PageUp", @"PageDown" ]];
  if (field && ![told containsObject:name]) return;
  if (name.length) _runtime->dispatchEvent(0, "key", std::string(name.UTF8String) + "," + (control ? "c" : "") + (command ? "m" : "") + (flags & NSEventModifierFlagOption ? "a" : "") + (flags & NSEventModifierFlagShift ? "s" : "") + (field ? "f" : ""));
  // Escape is back, as on Windows (a dialog or a sheet closes; it never ends the app)
  if ([name isEqualToString:@"Escape"]) _runtime->dispatchEvent(0, "back", std::string("key"));
}

- (void)resize {
  NSSize size = _window.contentView.bounds.size;
  // the system's mode; the app may have chosen another one for itself
  NSString* style = [NSUserDefaults.standardUserDefaults stringForKey:@"AppleInterfaceStyle"];
  _runtime->setWindow({(float)size.width, (float)size.height, {}, (bool)[style isEqualToString:@"Dark"]});
}

- (void)application:(NSApplication*)app openURLs:(NSArray<NSURL*>*)urls {
  for (NSURL* url in urls)
    if (_runtime && !_host->openUrl(url)) _runtime->dispatchEvent(0, "url", std::string(url.absoluteString.UTF8String));
}

- (void)applicationWillTerminate:(NSNotification*)note {
  if (_runtime) _runtime->finish();
}

- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication*)app { return YES; }
@end

static void addMenu() {
  // without an Edit menu, cut / copy / paste shortcuts don't work in text fields
  NSMenu* bar = [NSMenu new];
  NSMenu* app = [NSMenu new];
  [app addItemWithTitle:@"Hide" action:@selector(hide:) keyEquivalent:@"h"];
  [app addItemWithTitle:@"Quit" action:@selector(terminate:) keyEquivalent:@"q"];
  NSMenu* edit = [[NSMenu alloc] initWithTitle:@"Edit"];
  [edit addItemWithTitle:@"Undo" action:@selector(undo:) keyEquivalent:@"z"];
  [edit addItemWithTitle:@"Cut" action:@selector(cut:) keyEquivalent:@"x"];
  [edit addItemWithTitle:@"Copy" action:@selector(copy:) keyEquivalent:@"c"];
  [edit addItemWithTitle:@"Paste" action:@selector(paste:) keyEquivalent:@"v"];
  [edit addItemWithTitle:@"Select All" action:@selector(selectAll:) keyEquivalent:@"a"];
  NSMenu* window = [[NSMenu alloc] initWithTitle:@"Window"];
  [window addItemWithTitle:@"Minimize" action:@selector(performMiniaturize:) keyEquivalent:@"m"];
  [window addItemWithTitle:@"Close" action:@selector(performClose:) keyEquivalent:@"w"];
  [window addItemWithTitle:@"Full Screen" action:@selector(toggleFullScreen:) keyEquivalent:@"f"].keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagControl;
  for (NSMenu* menu in @[ app, edit, window ]) {
    NSMenuItem* item = [NSMenuItem new];
    item.submenu = menu;
    [bar addItem:item];
  }
  NSApp.mainMenu = bar;
}

int main() {
  @autoreleasepool {
    NSApplication* app = NSApplication.sharedApplication;
    app.activationPolicy = NSApplicationActivationPolicyRegular;
    AppDelegate* delegate = [AppDelegate new];
    app.delegate = delegate;
    addMenu();
    [app run];
  }
}
