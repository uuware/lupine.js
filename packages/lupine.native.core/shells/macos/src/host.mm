#import "host.h"
#include <dlfcn.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#include <lupine/path.h>

// ---- views ----------------------------------------------------------------------------------------------------

// AppKit sets the transform of a view's layer again whenever its frame changes.
@interface LNLayer : CALayer
- (void)setOwnTransform:(CATransform3D)transform;
@end
@implementation LNLayer {
  CATransform3D _own;
  BOOL _owned;
}
- (void)setOwnTransform:(CATransform3D)transform {
  _owned = YES;
  _own = transform;
  [super setTransform:transform];
}
- (void)setTransform:(CATransform3D)transform { [super setTransform:_owned ? _own : transform]; }
@end

@interface LNView ()
- (int)spanAt:(NSPoint)point;
@end
@implementation LNView {
  NSTimer* _hold;
  BOOL _held;
  int _span; // pressed
}
- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    self.wantsLayer = YES;
    _feedback = YES;
  }
  return self;
}
- (BOOL)isFlipped { return YES; }
- (CALayer*)makeBackingLayer { return [LNLayer layer]; }
- (NSView*)hitTest:(NSPoint)point {
  NSView* hit = self.through ? nil : [super hitTest:point];
  return hit == self && self.boxNone ? nil : hit;
}
- (BOOL)acceptsFirstMouse:(NSEvent*)event { return YES; }
- (void)touch:(NSString*)type event:(NSEvent*)event {
  if (!self.onTouch) return;
  const NSPoint p = [self convertPoint:event.locationInWindow fromView:nil];
  const CGFloat height = self.window.contentView.bounds.size.height;
  self.onTouch([NSString stringWithFormat:@"%@,%.0f,0|1,%.2f,%.2f,%.2f,%.2f", type, event.timestamp * 1000, p.x, p.y, event.locationInWindow.x, height - event.locationInWindow.y]);
}
// the views around it hear about touches too, as on the other platforms
- (void)touchUp:(NSString*)type event:(NSEvent*)event {
  for (NSView* v = self; v; v = v.superview)
    if ([v isKindOfClass:LNView.class]) [(LNView*)v touch:type event:event];
}
// a pinch of the trackpad: zoom events (by how much since the last one) for the pinches of gestures.ts
- (void)magnifyWithEvent:(NSEvent*)event {
  const BOOL end = event.phase & (NSEventPhaseEnded | NSEventPhaseCancelled);
  const CGFloat height = self.window.contentView.bounds.size.height;
  BOOL heard = NO;
  for (NSView* v = self; v; v = v.superview) {
    if (![v isKindOfClass:LNView.class] || !((LNView*)v).onTouch) continue;
    const NSPoint p = [v convertPoint:event.locationInWindow fromView:nil];
    ((LNView*)v).onTouch([NSString stringWithFormat:@"%@,%.0f,0,%.4f|0,%.2f,%.2f,%.2f,%.2f", end ? @"zoomend" : @"zoom", event.timestamp * 1000, 1 + event.magnification, p.x, p.y, event.locationInWindow.x, height - event.locationInWindow.y]);
    heard = YES;
  }
  if (!heard) [super magnifyWithEvent:event];
}
// a wheel or a trackpad: to the view that asks for it, else to the scroll views around it
- (void)scrollWheel:(NSEvent*)event {
  if (!self.onWheel) return [super scrollWheel:event];
  // the lines of a wheel: about as far as a scroll view goes for one
  const CGFloat k = event.hasPreciseScrollingDeltas ? 1 : 10;
  const NSPoint p = [self convertPoint:event.locationInWindow fromView:nil];
  self.onWheel([NSString stringWithFormat:@"%.2f,%.2f,%.2f,%.2f", -event.scrollingDeltaX * k, -event.scrollingDeltaY * k, p.x, p.y]);
}
- (LNView*)pressable {
  for (NSView* v = self; v; v = v.superview) {
    if (![v isKindOfClass:LNView.class]) continue;
    if (((LNView*)v).onPress || ((LNView*)v).onLongPress) return (LNView*)v;
    if (((LNView*)v).catchTouches) return nil;
  }
  return nil;
}
- (int)spanAt:(NSPoint)point {
  NSTextField* label = self.onSpan ? (NSTextField*)self.subviews.firstObject : nil;
  // a label cell has 2pt of its own on each side
  return label ? lupine::spanAt(label.attributedStringValue, NSMakeSize(label.frame.size.width - 4, label.frame.size.height), (int)label.maximumNumberOfLines, NSMakePoint(point.x - label.frame.origin.x - 2, point.y - label.frame.origin.y)) : -1;
}
- (void)setOnHover:(void (^)(BOOL))onHover {
  _onHover = [onHover copy];
  [self addTrackingArea:[[NSTrackingArea alloc] initWithRect:NSZeroRect options:NSTrackingMouseEnteredAndExited | NSTrackingActiveInKeyWindow | NSTrackingInVisibleRect owner:self userInfo:nil]];
}
- (void)mouseEntered:(NSEvent*)event {
  if (self.onHover) self.onHover(YES);
}
- (void)mouseExited:(NSEvent*)event {
  if (self.onHover) self.onHover(NO);
}
- (void)mouseDown:(NSEvent*)event {
  [self touchUp:@"start" event:event];
  _span = [self spanAt:[self convertPoint:event.locationInWindow fromView:nil]];
  if (_span >= 0) return;
  LNView* p = self.pressable;
  if (!p) return;
  _held = NO;
  if (p.onPress) p.layer.opacity = p.feedback ? 0.6 : 1;
  if (p.onLongPress) {
    __weak LNView* me = self;
    _hold = [NSTimer scheduledTimerWithTimeInterval:0.5 repeats:NO block:^(NSTimer*) {
      LNView* v = me;
      if (!v) return;
      v->_held = YES;
      p.layer.opacity = 1;
      p.onLongPress();
    }];
  }
}
// a right click is a long press (a context menu); without one, the views that follow touches hear of it, where it is
// (secondary: the long press of gestures.ts)
- (void)rightMouseDown:(NSEvent*)event {
  LNView* p = self.pressable;
  if (p && p.onLongPress) return p.onLongPress();
  BOOL heard = NO;
  for (NSView* v = self; v; v = v.superview) {
    if (![v isKindOfClass:LNView.class] || !((LNView*)v).onTouch) continue;
    [(LNView*)v touch:@"secondary" event:event];
    heard = YES;
  }
  if (!heard) [super rightMouseDown:event];
}
- (void)mouseDragged:(NSEvent*)event {
  [self touchUp:@"move" event:event];
  if (fabs(event.deltaX) + fabs(event.deltaY) > 3) [_hold invalidate];
}
- (void)mouseUp:(NSEvent*)event {
  [self touchUp:@"end" event:event];
  [_hold invalidate];
  if (_span >= 0) {
    if ([self spanAt:[self convertPoint:event.locationInWindow fromView:nil]] == _span) self.onSpan(_span);
    return;
  }
  LNView* p = self.pressable;
  if (!p) return;
  p.layer.opacity = 1;
  if (!_held && p.onPress && NSPointInRect([p convertPoint:event.locationInWindow fromView:nil], p.bounds)) p.onPress();
}
@end

// A label must not swallow clicks meant for the view around it.
@interface LNLabel : NSTextField {
 @public
  lupine::GradientSpec gradient; // textGradient: the letters show it
  BOOL hasGradient;
}
@end
@implementation LNLabel
- (NSView*)hitTest:(NSPoint)point { return self.selectable ? [super hitTest:point] : nil; }
- (void)drawRect:(NSRect)rect {
  // a label cell has 2pt of its own on each side
  lupine::paintBacks(self.attributedStringValue, NSMakeSize(self.bounds.size.width - 4, self.bounds.size.height), (int)self.maximumNumberOfLines, NSMakePoint(2, 0));
  if (!hasGradient) return [super drawRect:rect];
  // the letters, then the gradient only where they are; over the box of the text view, as background-clip: text
  CGContextRef c = NSGraphicsContext.currentContext.CGContext;
  CGContextBeginTransparencyLayer(c, nullptr);
  [super drawRect:rect];
  CGContextSaveGState(c);
  CGContextSetBlendMode(c, kCGBlendModeSourceIn);
  NSRect box = self.superview ? [self convertRect:self.superview.bounds fromView:self.superview] : self.bounds;
  if (!self.isFlipped) {
    CGContextTranslateCTM(c, 0, self.bounds.size.height);
    CGContextScaleCTM(c, 1, -1);
    box.origin.y = self.bounds.size.height - NSMaxY(box);
  }
  lupine::paintGradient(c, gradient, box);
  CGContextRestoreGState(c);
  CGContextEndTransparencyLayer(c);
}
@end

// Draws a 24 x 24 path in one color.
@interface LNIcon : NSView
@property(nonatomic) std::string path;
@property(nonatomic) NSColor* color;
@property(nonatomic) BOOL fill;
@property(nonatomic) CGFloat strokeWidth;
@end
@implementation LNIcon
- (BOOL)isFlipped { return YES; }
- (NSView*)hitTest:(NSPoint)point { return nil; }
- (void)drawRect:(NSRect)rect {
  NSBezierPath* path = [NSBezierPath bezierPath];
  lupine::eachPathCommand(
      _path, [&](float x, float y) { [path moveToPoint:NSMakePoint(x, y)]; }, [&](float x, float y) { [path lineToPoint:NSMakePoint(x, y)]; },
      [&](float a, float b, float c, float d, float x, float y) {
        [path curveToPoint:NSMakePoint(x, y) controlPoint1:NSMakePoint(a, b) controlPoint2:NSMakePoint(c, d)];
      },
      [&] { [path closePath]; });
  NSAffineTransform* t = [NSAffineTransform transform];
  const CGFloat scale = MIN(self.bounds.size.width, self.bounds.size.height) / 24;
  [t scaleBy:scale];
  [path transformUsingAffineTransform:t];
  NSColor* color = _color ?: NSColor.labelColor;
  if (_fill) {
    [color setFill];
    [path fill];
  } else {
    [color setStroke];
    path.lineWidth = _strokeWidth * scale;
    path.lineCapStyle = NSLineCapStyleRound;
    path.lineJoinStyle = NSLineJoinStyleRound;
    [path stroke];
  }
}
@end

@interface LNCanvas : LNView {
 @public
  lupine::Drawing drawing;
}
@end
@implementation LNCanvas
- (instancetype)initWithFrame:(NSRect)frame {
  // a layer of an own class isn't drawn otherwise
  if ((self = [super initWithFrame:frame])) self.layerContentsRedrawPolicy = NSViewLayerContentsRedrawDuringViewResize;
  return self;
}
- (void)drawRect:(NSRect)rect {
  CGContextRef c = NSGraphicsContext.currentContext.CGContext;
  CGContextClipToRect(c, self.bounds);
  lupine::paint(c, drawing);
}
@end

@interface LNPicture : LNView
@property(nonatomic) id picture; // CGImageRef
@property(nonatomic, copy) NSString* source;
@property(nonatomic) NSColor* tint;
@property(nonatomic) std::string mode;
@end
@implementation LNPicture
- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _mode = "cover";
    self.layerContentsRedrawPolicy = NSViewLayerContentsRedrawDuringViewResize; // see LNCanvas
  }
  return self;
}
- (BOOL)wantsDefaultClipping { return YES; }
- (void)drawRect:(NSRect)rect {
  CGImageRef image = (__bridge CGImageRef)_picture;
  if (!image) return;
  const CGFloat w = CGImageGetWidth(image), h = CGImageGetHeight(image);
  const CGSize box = self.bounds.size;
  CGFloat dw = box.width, dh = box.height;
  if (_mode == "center") {
    dw = w;
    dh = h;
  } else if (_mode != "stretch") {
    const CGFloat k = _mode == "contain" ? MIN(box.width / w, box.height / h) : MAX(box.width / w, box.height / h);
    dw = w * k;
    dh = h * k;
  }
  const CGRect to = CGRectMake((box.width - dw) / 2, (box.height - dh) / 2, dw, dh);
  CGContextRef c = NSGraphicsContext.currentContext.CGContext;
  CGContextSaveGState(c);
  CGContextClipToRect(c, self.bounds);
  CGContextTranslateCTM(c, 0, box.height);
  CGContextScaleCTM(c, 1, -1);
  CGContextSetInterpolationQuality(c, kCGInterpolationHigh);
  if (_tint) {
    CGContextBeginTransparencyLayer(c, nullptr);
    CGContextDrawImage(c, to, image);
    CGContextSetBlendMode(c, kCGBlendModeSourceIn);
    CGContextSetFillColorWithColor(c, _tint.CGColor);
    CGContextFillRect(c, to);
    CGContextEndTransparencyLayer(c);
  } else {
    CGContextDrawImage(c, to, image);
  }
  CGContextRestoreGState(c);
}
@end

@interface LNVideo : LNView <NSWindowDelegate>
@property(nonatomic) AVPlayer* player;
@property(nonatomic) AVPlayerLayer* playerLayer;
@property(nonatomic) LNItemWatch* watch;
@property(nonatomic) LNPlayerWatch* playerWatch;
@property(nonatomic) NSWindow* fullWindow; // the video on the whole screen
- (void)fullScreen:(BOOL)on;
@end

// Escape leaves the full screen.
@interface LNVideoWindow : NSWindow
@end
@implementation LNVideoWindow
- (BOOL)canBecomeKeyWindow { return YES; }
- (void)cancelOperation:(id)sender {
  if (self.styleMask & NSWindowStyleMaskFullScreen) [self toggleFullScreen:nil];
  else [self close];
}
@end

@implementation LNVideo
// a window of its own in a full screen space, with the same player
- (void)fullScreen:(BOOL)on {
  if (!on) {
    NSWindow* w = _fullWindow;
    if (w && (w.styleMask & NSWindowStyleMaskFullScreen)) [w toggleFullScreen:nil];
    else [w close];
    return;
  }
  if (_fullWindow) return;
  NSScreen* screen = self.window.screen ?: NSScreen.mainScreen;
  LNVideoWindow* w = [[LNVideoWindow alloc] initWithContentRect:screen.frame styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskResizable backing:NSBackingStoreBuffered defer:NO];
  w.releasedWhenClosed = NO;
  w.collectionBehavior = NSWindowCollectionBehaviorFullScreenPrimary;
  w.backgroundColor = NSColor.blackColor;
  w.title = self.window.title ?: @"";
  w.delegate = self;
  NSView* content = [[NSView alloc] initWithFrame:w.contentView.bounds];
  content.wantsLayer = YES;
  content.layer.backgroundColor = NSColor.blackColor.CGColor;
  AVPlayerLayer* layer = [AVPlayerLayer playerLayerWithPlayer:_player];
  layer.videoGravity = AVLayerVideoGravityResizeAspect;
  layer.frame = content.bounds;
  layer.autoresizingMask = kCALayerWidthSizable | kCALayerHeightSizable;
  [content.layer addSublayer:layer];
  w.contentView = content;
  _fullWindow = w;
  [w makeKeyAndOrderFront:nil];
  [w toggleFullScreen:nil];
}
- (void)windowDidExitFullScreen:(NSNotification*)note { [_fullWindow close]; }
- (void)windowWillClose:(NSNotification*)note {
  NSWindow* w = note.object;
  if (w != _fullWindow) return;
  w.delegate = nil;
  _fullWindow = nil;
  [self.window makeKeyAndOrderFront:nil];
}
- (void)layout {
  [super layout];
  [CATransaction begin];
  CATransaction.disableActions = YES;
  _playerLayer.frame = self.bounds;
  [CATransaction commit];
}
- (void)setFrameSize:(NSSize)size {
  [super setFrameSize:size];
  [self layout];
}
@end

// A horizontal pager also turns the vertical wheel of a page around it over to the page.
@interface LNScroll : NSScrollView
@property(nonatomic) BOOL horizontal;
@property(nonatomic) BOOL locked;
@property(nonatomic, copy) void (^onPull)(double distance); // beyond the top; 0: let go
@property(nonatomic, copy) void (^onRest)(void);
@end
@implementation LNScroll {
  double _pulled;
  NSTimer *_release, *_rest;
}
// also when the system switches to bars that take their width from the content
- (void)setScrollerStyle:(NSScrollerStyle)style { [super setScrollerStyle:NSScrollerStyleOverlay]; }
- (void)scrollWheel:(NSEvent*)event {
  if (self.locked || (self.horizontal && fabs(event.scrollingDeltaY) > fabs(event.scrollingDeltaX))) [self.nextResponder scrollWheel:event];
  else [super scrollWheel:event];
  if (self.onRest && event.phase == NSEventPhaseNone && event.momentumPhase == NSEventPhaseNone) {
    // a wheel
    [_rest invalidate];
    __weak LNScroll* me = self;
    _rest = [NSTimer scheduledTimerWithTimeInterval:0.15 repeats:NO block:^(NSTimer*) { if (me.onRest) me.onRest(); }];
  }
  if (!self.onPull || event.momentumPhase != NSEventPhaseNone) return;
  const BOOL atTop = self.contentView.bounds.origin.y <= 0;
  if (atTop && (_pulled > 0 || event.scrollingDeltaY > 0)) {
    _pulled = MAX(0, _pulled + event.scrollingDeltaY * (event.hasPreciseScrollingDeltas ? 0.5 : 8));
    self.onPull(_pulled);
  }
  const BOOL wheel = event.phase == NSEventPhaseNone;
  if (!wheel && !(event.phase & (NSEventPhaseEnded | NSEventPhaseCancelled)) && _pulled > 0 && atTop) return;
  [_release invalidate];
  if (_pulled <= 0) return;
  __weak LNScroll* me = self;
  // a wheel doesn't tell when it is let go
  _release = [NSTimer scheduledTimerWithTimeInterval:wheel ? 0.2 : 0 repeats:NO block:^(NSTimer*) { [me letGo]; }];
}
- (void)letGo {
  _pulled = 0;
  if (self.onPull) self.onPull(0);
}
@end

@interface LNTarget : NSObject <NSTextFieldDelegate, NSTextViewDelegate, WKNavigationDelegate, WKScriptMessageHandler>
@property(nonatomic, copy) void (^onAction)(id sender);
@property(nonatomic, copy) void (^onText)(NSString* text);
@property(nonatomic, copy) void (^onSubmit)(NSString* text);
@property(nonatomic, copy) void (^onFocus)(BOOL on);
@property(nonatomic, copy) void (^onMessage)(NSString* text);
@property(nonatomic, copy) void (^onLoad)(NSString* url);
@property(nonatomic) NSMutableArray* observers;
@property(nonatomic) NSInteger maxLength;
@property(nonatomic) NSTextField* placeholder; // of a text area
@property(nonatomic, copy) void (^onEdit)(void); // any change of the text, for its size
@property(nonatomic) BOOL focused;
@end
@implementation LNTarget
// begin-editing comes only with the first key, so the window also tells when a field gets the focus
- (void)focus:(BOOL)on {
  if (on == self.focused) return;
  self.focused = on;
  if (self.onFocus) self.onFocus(on);
}
- (void)action:(id)sender {
  if (self.onAction) self.onAction(sender);
}
- (void)controlTextDidChange:(NSNotification*)note {
  NSTextField* field = note.object;
  NSTextView* editor = (NSTextView*)field.currentEditor;
  if (editor.hasMarkedText) return;
  if (self.maxLength > 0 && field.stringValue.length > (NSUInteger)self.maxLength) field.stringValue = [field.stringValue substringToIndex:self.maxLength];
  if (self.onEdit) self.onEdit();
  if (self.onText) self.onText(field.stringValue);
}
- (void)controlTextDidBeginEditing:(NSNotification*)note { [self focus:YES]; }
- (void)controlTextDidEndEditing:(NSNotification*)note { [self focus:NO]; }
- (BOOL)control:(NSControl*)control textView:(NSTextView*)view doCommandBySelector:(SEL)command {
  if (command == @selector(insertNewline:) && self.onSubmit) {
    self.onSubmit(control.stringValue);
    return YES;
  }
  return NO;
}
- (void)textDidChange:(NSNotification*)note {
  NSTextView* view = note.object;
  self.placeholder.hidden = view.string.length > 0;
  if (self.onEdit) self.onEdit();
  if (view.hasMarkedText) return;
  if (self.onText) self.onText(view.string);
}
- (void)textDidBeginEditing:(NSNotification*)note { [self focus:YES]; }
- (void)textDidEndEditing:(NSNotification*)note { [self focus:NO]; }
- (void)userContentController:(WKUserContentController*)c didReceiveScriptMessage:(WKScriptMessage*)message {
  if (!self.onMessage) return;
  // where it comes from, in front (WebView in components.ts): \x01, 1 for the page itself (0: a frame in it), origin \n
  WKSecurityOrigin* from = message.frameInfo.securityOrigin;
  NSString* origin = from.host.length ? [NSString stringWithFormat:@"%@://%@", from.protocol, from.host] : @"null";
  if (from.host.length && from.port) origin = [origin stringByAppendingFormat:@":%ld", (long)from.port];
  self.onMessage([NSString stringWithFormat:@"\x01%d%@\n%@", message.frameInfo.isMainFrame, origin, [message.body description]]);
}
- (void)webView:(WKWebView*)web didFinishNavigation:(WKNavigation*)navigation {
  if (self.onLoad) self.onLoad(web.URL.absoluteString ?: @"");
}
@end

void lnFocusMoved(NSResponder* responder) {
  if (![responder isKindOfClass:NSTextView.class]) return;
  NSTextView* view = (NSTextView*)responder;
  id owner = view.isFieldEditor ? view.delegate : view; // a field edits through the window's field editor
  id target = [owner respondsToSelector:@selector(delegate)] ? [owner delegate] : nil;
  if ([target isKindOfClass:LNTarget.class]) [(LNTarget*)target focus:YES];
}

namespace lupine {
namespace {

// Keep the caret where the user is, never touch a composition, never write the same text.
void setInputText(NSTextField* field, NSString* text) {
  NSTextView* editor = (NSTextView*)field.currentEditor;
  if (editor.hasMarkedText || [field.stringValue isEqualToString:text]) return;
  if (!editor) {
    field.stringValue = text;
    return;
  }
  const NSInteger fromEnd = (NSInteger)editor.string.length - (NSInteger)NSMaxRange(editor.selectedRange);
  field.stringValue = text;
  editor.selectedRange = NSMakeRange(MAX(0, (NSInteger)text.length - fromEnd), 0);
}

NSComparisonResult byOrder(__kindof NSView* a, __kindof NSView* b, void* list) {
  NSArray* order = (__bridge NSArray*)list;
  const NSUInteger i = [order indexOfObjectIdenticalTo:a], j = [order indexOfObjectIdenticalTo:b];
  return i < j ? NSOrderedAscending : i > j ? NSOrderedDescending : NSOrderedSame;
}

std::string point(CGFloat x, CGFloat y) {
  char text[64];
  std::snprintf(text, sizeof text, "%.2f,%.2f", x, y);
  return text;
}

NSURL* toUrl(NSString* text) {
  if ([text hasPrefix:@"asset:/"]) return [NSURL fileURLWithPath:[NSBundle.mainBundle.resourcePath stringByAppendingPathComponent:[text substringFromIndex:7]]];
  return [text hasPrefix:@"/"] ? [NSURL fileURLWithPath:text] : [NSURL URLWithString:text];
}

} // namespace

MacHost::MacHost(LNView* root) {
  Entry e;
  e.type = "view";
  e.view = e.container = root;
  e.children = [NSMutableArray array];
  views_[Runtime::kRoot] = e;
}

void MacHost::createView(int node, const std::string& type) {
  Entry e;
  e.type = type;
  e.children = [NSMutableArray array];
  LNTarget* target = [LNTarget new];
  target.observers = [NSMutableArray array];
  e.target = target;
  if (type == "button") {
    e.view = [NSButton buttonWithTitle:@"" target:target action:@selector(action:)];
  } else if (type == "switch") {
    NSSwitch* control = [NSSwitch new];
    control.target = target;
    control.action = @selector(action:);
    e.view = control;
  } else if (type == "input") {
    NSTextField* field = [NSTextField textFieldWithString:@""];
    field.delegate = target;
    field.cell.scrollable = YES;
    field.cell.wraps = NO;
    e.label = field;
    e.view = field;
  } else if (type == "textarea") {
    NSScrollView* scroll = [NSTextView scrollableTextView];
    NSTextView* area = scroll.documentView;
    area.delegate = target;
    area.richText = NO;
    area.drawsBackground = NO;
    scroll.drawsBackground = NO;
    scroll.borderType = NSBezelBorder;
    scroll.scrollerStyle = NSScrollerStyleOverlay;
    target.placeholder = [LNLabel wrappingLabelWithString:@""];
    target.placeholder.selectable = NO;
    target.placeholder.textColor = NSColor.placeholderTextColor;
    [area addSubview:target.placeholder];
    e.area = area;
    e.view = scroll;
  } else if (type == "slider") {
    NSSlider* slider = [NSSlider sliderWithValue:0 minValue:0 maxValue:1 target:target action:@selector(action:)];
    slider.continuous = YES;
    e.view = slider;
  } else if (type == "icon") {
    LNIcon* icon = [LNIcon new];
    icon.strokeWidth = 2;
    e.view = icon;
  } else if (type == "scroll") {
    LNScroll* scroll = [LNScroll new];
    scroll.hasVerticalScroller = YES;
    // a legacy scroller would take its width from the content, which Yoga doesn't know about
    scroll.scrollerStyle = NSScrollerStyleOverlay;
    scroll.drawsBackground = NO;
    scroll.wantsLayer = YES;
    scroll.automaticallyAdjustsContentInsets = NO;
    LNView* content = [LNView new];
    scroll.documentView = content;
    e.container = content;
    e.view = scroll;
  } else if (type == "image") {
    e.view = [LNPicture new];
  } else if (type == "canvas") {
    e.view = [LNCanvas new];
  } else if (type == "spinner") {
    NSProgressIndicator* spinner = [NSProgressIndicator new];
    spinner.style = NSProgressIndicatorStyleSpinning;
    spinner.controlSize = NSControlSizeSmall;
    [spinner startAnimation:nil];
    e.view = spinner;
  } else if (type == "webview") {
    WKWebViewConfiguration* config = [WKWebViewConfiguration new];
    [config.userContentController addScriptMessageHandler:target name:@"lupine"];
    [config.userContentController addUserScript:[[WKUserScript alloc] initWithSource:@"window.lupine={postMessage:t=>webkit.messageHandlers.lupine.postMessage(String(t))}" injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];
    WKWebView* web = [[WKWebView alloc] initWithFrame:NSZeroRect configuration:config];
    web.navigationDelegate = target;
    e.view = web;
  } else if (type == "video") {
    LNVideo* video = [LNVideo new];
    video.player = [AVPlayer new];
    video.playerLayer = [AVPlayerLayer playerLayerWithPlayer:video.player];
    [video.layer addSublayer:video.playerLayer];
    e.view = video;
  } else if (type.find('.') != std::string::npos && (e.view = moduleView(node, type))) {
    e.module = true;
    e.view.wantsLayer = YES;
  } else {
    LNView* view = [LNView new];
    e.view = view;
    if (type == "text") {
      LNLabel* label = [LNLabel wrappingLabelWithString:@""];
      label.selectable = NO;
      [view addSubview:label];
      e.label = label;
    }
  }
  if (!e.container) e.container = e.view;
  views_[node] = e;
  updateText(views_[node]);
}

void MacHost::destroyView(int node) {
  auto it = views_.find(node);
  if (it == views_.end()) return;
  LNTarget* target = it->second.target;
  target.onAction = nil;
  target.onText = nil;
  target.onSubmit = nil;
  target.onFocus = nil;
  target.onMessage = nil;
  target.onLoad = nil;
  for (id observer in target.observers) [NSNotificationCenter.defaultCenter removeObserver:observer];
  if (it->second.module && [it->second.view respondsToSelector:@selector(removed)]) [(id<LNModuleView>)it->second.view removed];
  if ([it->second.view isKindOfClass:LNVideo.class]) {
    LNVideo* video = (LNVideo*)it->second.view;
    [video.playerWatch stop];
    [video.fullWindow close];
    [video.player pause];
  }
  target.onEdit = nil;
  if ([it->second.view isKindOfClass:WKWebView.class]) [((WKWebView*)it->second.view).configuration.userContentController removeScriptMessageHandlerForName:@"lupine"];
  views_.erase(it);
}

void MacHost::insertView(int parent, int child, int index) {
  Entry& p = views_.at(parent);
  NSView* view = views_.at(child).view;
  if (view.superview == p.container) {
    // a move: removing the view would drop the keyboard focus
    [p.children removeObjectIdenticalTo:view];
    [p.children insertObject:view atIndex:index];
    [p.container sortSubviewsUsingFunction:byOrder context:(__bridge void*)p.children];
    return;
  }
  NSView* next = index < (int)p.children.count ? p.children[index] : nil;
  [p.children insertObject:view atIndex:index];
  [p.container addSubview:view positioned:next ? NSWindowBelow : NSWindowAbove relativeTo:next];
}

void MacHost::detachView(int parent, int child) {
  NSView* view = views_.at(child).view;
  [views_.at(parent).children removeObjectIdenticalTo:view];
  [view removeFromSuperview];
}

void MacHost::updateText(Entry& e) {
  if (e.type == "text") {
    NSTextField* label = e.label;
    label.maximumNumberOfLines = e.look.lines;
    label.cell.wraps = e.look.lines != 1;
    label.cell.truncatesLastVisibleLine = YES;
    label.lineBreakMode = e.look.lines == 1 ? NSLineBreakByTruncatingTail : NSLineBreakByWordWrapping;
    label.attributedStringValue = e.look.attributed();
  } else if (e.type == "input") {
    e.label.font = e.look.font();
    e.label.textColor = e.look.color ?: NSColor.labelColor;
    e.label.alignment = e.look.align == "center" ? NSTextAlignmentCenter : e.look.align == "right" ? NSTextAlignmentRight : NSTextAlignmentNatural;
  } else if (e.type == "textarea") {
    e.area.font = e.look.font();
    e.area.textColor = e.look.color ?: NSColor.labelColor;
    ((LNTarget*)e.target).placeholder.font = e.look.font();
  } else if (e.type == "button") {
    ((NSButton*)e.view).font = e.look.font();
  }
}

void MacHost::fontsChanged() {
  for (auto& entry : views_) updateText(entry.second);
}

void MacHost::updatePlaceholder(Entry& e) {
  NSString* text = toNS(e.placeholder);
  if (e.area) {
    NSTextField* label = ((LNTarget*)e.target).placeholder;
    label.stringValue = text;
    if (e.placeholderColor) label.textColor = e.placeholderColor;
    layoutLabel(e);
  } else if (e.placeholderColor) {
    e.label.placeholderAttributedString = [[NSAttributedString alloc] initWithString:text attributes:@{NSForegroundColorAttributeName : e.placeholderColor, NSFontAttributeName : e.look.font()}];
  } else {
    e.label.placeholderString = text;
  }
}

// The shape of a box shadow: the rounded box (as CSS), not what the view and its children draw. Without it, Core Animation
// works the shape out from the drawing, and a view at a fractional position (centred in a row of a fractional height)
// gets a second, offset shadow under it, cut off at the bounds of its parent.
static void updateShadowPath(CALayer* layer, NSRect bounds) {
  if (layer.shadowOpacity <= 0) {
    layer.shadowPath = nil;
    return;
  }
  const CGFloat r = MIN(layer.cornerRadius, MIN(bounds.size.width, bounds.size.height) / 2);
  const CACornerMask m = layer.maskedCorners;
  const CGFloat x0 = NSMinX(bounds), y0 = NSMinY(bounds), x1 = NSMaxX(bounds), y1 = NSMaxY(bounds);
  const auto at = [&](CACornerMask c) { return (m & c) ? r : 0; };
  CGMutablePathRef path = CGPathCreateMutable();
  const CGFloat tl = at(kCALayerMinXMinYCorner), tr = at(kCALayerMaxXMinYCorner), br = at(kCALayerMaxXMaxYCorner), bl = at(kCALayerMinXMaxYCorner);
  CGPathMoveToPoint(path, nullptr, x0 + tl, y0);
  CGPathAddArcToPoint(path, nullptr, x1, y0, x1, y1, tr);
  CGPathAddArcToPoint(path, nullptr, x1, y1, x0, y1, br);
  CGPathAddArcToPoint(path, nullptr, x0, y1, x0, y0, bl);
  CGPathAddArcToPoint(path, nullptr, x0, y0, x1, y0, tl);
  CGPathCloseSubpath(path);
  layer.shadowPath = path;
  CGPathRelease(path);
}

void MacHost::updateCorners(Entry& e) {
  CALayer* layer = e.view.layer;
  double radius = e.radius;
  CACornerMask mask = 0;
  // the layer of a flipped view has its origin at the top
  static const CACornerMask corners[4] = {kCALayerMinXMinYCorner, kCALayerMaxXMinYCorner, kCALayerMaxXMaxYCorner, kCALayerMinXMaxYCorner};
  bool some = false;
  for (int i = 0; i < 4; i++) {
    const double r = e.corners[i] >= 0 ? e.corners[i] : e.radius;
    if (e.corners[i] >= 0) some = true;
    if (r > 0) mask |= corners[i];
    radius = MAX(radius, r);
  }
  // as CSS: never more than half of the box (Core Animation makes a larger one a diamond)
  if (e.frame.width > 0 && e.frame.height > 0) radius = MIN(radius, MIN(e.frame.width, e.frame.height) / 2);
  layer.cornerRadius = radius;
  layer.maskedCorners = some ? mask : corners[0] | corners[1] | corners[2] | corners[3];
  e.gradient.cornerRadius = radius;
  e.gradient.maskedCorners = layer.maskedCorners;
  if (e.type == "image" || e.type == "scroll") layer.masksToBounds = radius > 0;
  e.border.layer.cornerRadius = radius;
  e.border.layer.maskedCorners = layer.maskedCorners;
  updateShadowPath(layer, e.view.bounds);
}

void MacHost::setSource(int node, const std::string& src) {
  Entry& e = views_.at(node);
  NSString* source = toNS(src);
  e.src = src;
  if (e.type == "image") {
    LNPicture* view = (LNPicture*)e.view;
    NSString* wanted = [source stringByAppendingFormat:@"\n%@", toNS(e.headers)];
    view.source = wanted;
    if (!source.length) {
      view.picture = nil;
      view.needsDisplay = YES;
      return;
    }
    loadImage(source, toNS(e.headers), ^(CGImageRef image, NSString* error) {
      if (views_.find(node) == views_.end() || ![view.source isEqualToString:wanted]) return;
      view.picture = (__bridge id)image;
      view.needsDisplay = YES;
      if (image) emit(node, "load", point(CGImageGetWidth(image), CGImageGetHeight(image)));
      else emit(node, "error", fromNS(error));
    });
  } else if (e.type == "webview") {
    NSURL* url = toUrl(source);
    if (url.fileURL) [(WKWebView*)e.view loadFileURL:url allowingReadAccessToURL:url.URLByDeletingLastPathComponent];
    else if (url) [(WKWebView*)e.view loadRequest:[NSURLRequest requestWithURL:url]];
  } else if (e.type == "video") {
    LNVideo* video = (LNVideo*)e.view;
    NSURL* url = toUrl(source);
    NSDictionary* options = e.headers.empty() ? nil : @{@"AVURLAssetHTTPHeaderFieldsKey" : parseHeaders(toNS(e.headers))};
    AVPlayerItem* item = url ? [AVPlayerItem playerItemWithAsset:[AVURLAsset URLAssetWithURL:url options:options]] : nil;
    [video.player replaceCurrentItemWithPlayerItem:item];
    LNTarget* target = e.target;
    for (id observer in target.observers) [NSNotificationCenter.defaultCenter removeObserver:observer];
    [target.observers removeAllObjects];
    [target.observers addObject:[NSNotificationCenter.defaultCenter addObserverForName:AVPlayerItemDidPlayToEndTimeNotification object:item queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification*) {
      auto it = views_.find(node);
      if (it == views_.end()) return;
      if (it->second.loop) {
        [video.player seekToTime:kCMTimeZero];
        [video.player play];
      }
      emit(node, "end", {});
    }]];
    video.watch = item ? [[LNItemWatch alloc] initWithItem:item done:^(CGSize size, NSString* error) {
      if (views_.find(node) == views_.end()) return;
      if (error) return emit(node, "error", fromNS(error));
      emit(node, "load", videoLoaded(size, item));
      [video.playerWatch progressNow];
    }] : nil;
    if (!e.paused) [video.player play];
  }
}

void MacHost::setProp(int node, const std::string& name, const Value& value) {
  Entry& e = views_.at(node);
  if (e.module && !isCommonProp(name)) {
    [(id<LNModuleView>)e.view setProp:toNS(name) value:toObject(value)];
    return;
  }
  CALayer* layer = e.view.layer;
  if (e.type != "icon" && e.type != "spinner" && e.look.set(name, value)) {
    updateText(e);
    sendContentSize(node);
  } else if (name == "textGradient") {
    if (LNLabel* label = [e.label isKindOfClass:LNLabel.class] ? (LNLabel*)e.label : nil) {
      label->gradient = GradientSpec();
      label->hasGradient = parseGradient(toString(value), label->gradient);
      label.needsDisplay = YES;
    }
  } else if (name == "title") {
    if (e.type == "button") ((NSButton*)e.view).title = toNS(value);
  } else if (name == "value") {
    if (e.type == "input") {
      setInputText(e.label, toNS(value));
      sendContentSize(node);
    }
    else if (e.type == "textarea") {
      NSString* text = toNS(value);
      if (!e.area.hasMarkedText && ![e.area.string isEqualToString:text]) {
        const NSInteger fromEnd = (NSInteger)e.area.string.length - (NSInteger)NSMaxRange(e.area.selectedRange);
        e.area.string = text;
        e.area.selectedRange = NSMakeRange(MAX(0, (NSInteger)text.length - fromEnd), 0);
      }
      ((LNTarget*)e.target).placeholder.hidden = text.length > 0;
      sendContentSize(node);
    } else if (e.type == "switch") {
      const NSControlStateValue state = toBool(value) ? NSControlStateValueOn : NSControlStateValueOff;
      if (((NSSwitch*)e.view).state != state) ((NSSwitch*)e.view).state = state;
    } else if (e.type == "slider") {
      e.value = toNumber(value);
      ((NSSlider*)e.view).doubleValue = e.value;
    }
  } else if (name == "min") {
    ((NSSlider*)e.view).minValue = toNumber(value);
    ((NSSlider*)e.view).doubleValue = e.value;
  } else if (name == "max") {
    ((NSSlider*)e.view).maxValue = toNumber(value, 1);
    ((NSSlider*)e.view).doubleValue = e.value;
  } else if (name == "step") {
    NSSlider* slider = (NSSlider*)e.view;
    slider.numberOfTickMarks = (NSInteger)round((slider.maxValue - slider.minValue) / toNumber(value, 1)) + 1;
    slider.allowsTickMarkValuesOnly = YES;
  } else if (name == "path") {
    ((LNIcon*)e.view).path = toString(value);
    e.view.needsDisplay = YES;
  } else if (name == "fill") {
    ((LNIcon*)e.view).fill = toBool(value);
  } else if (name == "strokeWidth") {
    ((LNIcon*)e.view).strokeWidth = toNumber(value, 2);
  } else if (name == "src") {
    setSource(node, toString(value));
  } else if (name == "headers") {
    e.headers = toString(value);
    if (!e.src.empty()) setSource(node, std::string(e.src));
  } else if (name == "selectable") {
    e.label.selectable = e.label.allowsEditingTextAttributes = toBool(value);
  } else if (name == "html") {
    [(WKWebView*)e.view loadHTMLString:toNS(value) baseURL:nil];
  } else if (name == "resizeMode") {
    if (e.type == "image") {
      ((LNPicture*)e.view).mode = toString(value);
      e.view.needsDisplay = YES;
    } else if (e.type == "video") {
      ((LNVideo*)e.view).playerLayer.videoGravity = toString(value) == "cover" ? AVLayerVideoGravityResizeAspectFill : AVLayerVideoGravityResizeAspect;
    }
  } else if (name == "tintColor") {
    ((LNPicture*)e.view).tint = toColor(value);
    e.view.needsDisplay = YES;
  } else if (name == "paused") {
    e.paused = toBool(value);
    AVPlayer* player = ((LNVideo*)e.view).player;
    if (e.paused) [player pause];
    else [player play];
  } else if (name == "muted") {
    ((LNVideo*)e.view).player.muted = toBool(value);
  } else if (name == "loop") {
    e.loop = toBool(value);
  } else if (name == "size") {
    ((NSProgressIndicator*)e.view).controlSize = toString(value) == "large" ? NSControlSizeRegular : NSControlSizeSmall;
  } else if (name == "bare") {
    const bool bare = toBool(value);
    if (e.area) {
      ((NSScrollView*)e.view).borderType = bare ? NSNoBorder : NSBezelBorder;
      e.area.textContainerInset = NSZeroSize;
      e.area.textContainer.lineFragmentPadding = 0;
    } else {
      e.label.bordered = e.label.bezeled = !bare;
      e.label.drawsBackground = !bare;
      e.label.focusRingType = bare ? NSFocusRingTypeNone : NSFocusRingTypeDefault;
    }
  } else if (name == "horizontal") {
    LNScroll* scroll = (LNScroll*)e.view;
    scroll.horizontal = toBool(value);
    scroll.hasHorizontalScroller = NO;
    scroll.hasVerticalScroller = !toBool(value);
    scroll.verticalScrollElasticity = NSScrollElasticityNone;
  } else if (name == "paging") {
    e.paging = toBool(value);
  } else if (name == "page") {
    e.page = toInt(value);
    scrollToPage(e, true);
  } else if (name == "scrollEnabled") {
    ((LNScroll*)e.view).locked = !(isNull(value) || toBool(value));
  } else if (name == "showsIndicator") {
    ((NSScrollView*)e.view).hasVerticalScroller = toBool(value);
  } else if (name == "feedback") {
    if ([e.view isKindOfClass:LNView.class]) ((LNView*)e.view).feedback = toBool(value);
  } else if (name == "catchTouches") {
    ((LNView*)e.view).catchTouches = toBool(value);
  } else if (name == "pointerEvents") {
    if ([e.view isKindOfClass:LNView.class]) {
      ((LNView*)e.view).through = toString(value) == "none";
      ((LNView*)e.view).boxNone = toString(value) == "box-none";
    }
  } else if (name == "snapInterval") {
    e.snap = toNumber(value);
    LNScroll* scroll = (LNScroll*)e.view;
    if (!scroll.onRest) {
      scroll.onRest = ^{ rest(node); };
      [((LNTarget*)e.target).observers addObject:[NSNotificationCenter.defaultCenter addObserverForName:NSScrollViewDidEndLiveScrollNotification object:scroll queue:nil usingBlock:^(NSNotification*) { rest(node); }]];
    }
  } else if (name == "hidden") {
    e.view.hidden = toBool(value);
  } else if (name == "transition") {
    e.transition = toNumber(value);
  } else if (name == "overflow") {
    e.view.wantsLayer = YES;
    e.view.layer.masksToBounds = toString(value) == "hidden";
  } else if (name == "appearance") {
    NSApp.appearance = [NSAppearance appearanceNamed:toString(value) == "dark" ? NSAppearanceNameDarkAqua : NSAppearanceNameAqua];
  } else if (name == "exit") {
    [NSApp terminate:nil];
  } else if (name == "placeholder") {
    e.placeholder = toString(value);
    updatePlaceholder(e);
  } else if (name == "placeholderColor") {
    e.placeholderColor = toColor(value);
    updatePlaceholder(e);
  } else if (name == "maxLength") {
    ((LNTarget*)e.target).maxLength = toInt(value);
  } else if (name == "editable") {
    const bool on = isNull(value) || toBool(value);
    if (e.area) e.area.editable = on;
    else e.label.editable = on;
  } else if (name == "autoFocus") {
    NSView* view = e.area ?: e.view;
    if (toBool(value)) dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 300 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{ [view.window makeFirstResponder:view]; });
  } else if (name == "secureTextEntry") {
    // the cell decides how text is shown, so the field has to be replaced
    const bool secure = toBool(value);
    if (e.type == "input" && secure != [e.label isKindOfClass:NSSecureTextField.class]) {
      NSTextField* old = e.label;
      NSTextField* field = secure ? [NSSecureTextField new] : [NSTextField textFieldWithString:@""];
      field.stringValue = old.stringValue;
      field.delegate = e.target;
      field.frame = old.frame;
      field.bordered = old.bordered;
      field.bezeled = old.bezeled;
      field.drawsBackground = old.drawsBackground;
      field.focusRingType = old.focusRingType;
      field.cell.scrollable = YES;
      field.cell.wraps = NO;
      if (old.superview) {
        NSMutableArray* siblings = nil;
        for (auto& entry : views_)
          if (entry.second.container == old.superview) siblings = entry.second.children;
        const NSUInteger at = [siblings indexOfObjectIdenticalTo:old];
        if (siblings && at != NSNotFound) siblings[at] = field;
        [old.superview replaceSubview:old with:field];
      }
      e.view = e.container = e.label = field;
      updateText(e);
      updatePlaceholder(e);
    }
  } else if (name == "disabled") {
    if ([e.view isKindOfClass:NSControl.class]) ((NSControl*)e.view).enabled = !toBool(value);
  } else if (name == "backgroundColor") {
    NSColor* c = toColor(value);
    if (e.type == "scroll") {
      ((NSScrollView*)e.view).drawsBackground = c != nil;
      if (c) ((NSScrollView*)e.view).backgroundColor = c;
    } else if (e.type == "input") {
      e.label.backgroundColor = c ?: NSColor.textBackgroundColor;
    } else if (e.type == "textarea") {
      e.area.drawsBackground = c != nil;
      if (c) e.area.backgroundColor = c;
    } else {
      layer.backgroundColor = c.CGColor;
    }
  } else if (name == "backgroundImage") {
    GradientSpec g;
    [e.gradient removeFromSuperlayer];
    e.gradient = nil;
    if (parseGradient(toString(value), g)) {
      e.gradient = [CAGradientLayer layer];
      NSMutableArray* colors = [NSMutableArray array];
      NSMutableArray* stops = [NSMutableArray array];
      for (size_t i = 0; i < g.colors.size(); i++) {
        [colors addObject:(id)g.colors[i].CGColor];
        [stops addObject:@(g.stops[i])];
      }
      e.gradient.colors = colors;
      e.gradient.locations = stops;
      const double a = g.angle * M_PI / 180;
      e.gradient.startPoint = CGPointMake(0.5 - sin(a) / 2, 0.5 + cos(a) / 2);
      e.gradient.endPoint = CGPointMake(0.5 + sin(a) / 2, 0.5 - cos(a) / 2);
      e.gradient.frame = e.view.bounds;
      e.gradient.zPosition = -1;
      [layer insertSublayer:e.gradient atIndex:0];
      updateCorners(e);
    }
  } else if (name == "boxShadow") {
    ShadowSpec s;
    const bool on = parseShadow(toString(value), s);
    // AppKit copies the view's shadow onto the layer again when the appearance changes: it must be this one, not a
    // default NSShadow (grey and sharp)
    NSShadow* shadow = nil;
    if (on) {
      shadow = [NSShadow new];
      shadow.shadowColor = s.color;
      shadow.shadowOffset = NSMakeSize(s.x, s.y);
      shadow.shadowBlurRadius = s.blur;
    }
    e.view.shadow = shadow;
    layer.masksToBounds = NO;
    layer.shadowOpacity = on ? 1 : 0;
    layer.shadowColor = s.color.CGColor;
    layer.shadowOffset = CGSizeMake(s.x, s.y);
    layer.shadowRadius = s.blur / 2;
    updateShadowPath(layer, e.view.bounds);
  } else if ((name == "borderColor" || name == "borderWidth") && e.type == "scroll") {
    // the clip view would cover the border of the scroll view's own layer
    if (!e.border) {
      e.border = [LNView new];
      ((LNView*)e.border).through = YES;
      e.border.frame = e.view.bounds;
      [e.view addSubview:e.border positioned:NSWindowAbove relativeTo:nil];
      updateCorners(e);
    }
    if (name == "borderColor") e.border.layer.borderColor = toColor(value).CGColor;
    else e.border.layer.borderWidth = toNumber(value);
  } else if (name == "borderColor") {
    layer.borderColor = toColor(value).CGColor;
  } else if (name == "borderWidth") {
    layer.borderWidth = toNumber(value);
  } else if (name == "borderRadius") {
    e.radius = toNumber(value);
    updateCorners(e);
  } else if (name == "borderTopLeftRadius" || name == "borderTopRightRadius" || name == "borderBottomRightRadius" || name == "borderBottomLeftRadius") {
    e.corners[name == "borderTopLeftRadius" ? 0 : name == "borderTopRightRadius" ? 1 : name == "borderBottomRightRadius" ? 2 : 3] = toNumber(value, -1);
    updateCorners(e);
  } else if (name == "opacity") {
    const double alpha = toNumber(value, 1);
    if (e.transition > 0 && e.view.window) {
      [NSAnimationContext beginGrouping];
      NSAnimationContext.currentContext.duration = e.transition / 1000;
      e.view.animator.alphaValue = alpha;
      [NSAnimationContext endGrouping];
    } else {
      e.view.alphaValue = alpha;
    }
  } else if (name == "scale" || name == "rotate" || name == "scaleX" || name == "scaleY" || name == "rotateX" || name == "rotateY") {
    const bool scale = name.compare(0, 5, "scale") == 0;
    (name == "scale" ? e.scale : name == "scaleX" ? e.scaleX : name == "scaleY" ? e.scaleY : name == "rotate" ? e.rotate : name == "rotateX" ? e.rotateX : e.rotateY) = toNumber(value, scale ? 1 : 0);
    transform(e);
  } else if (name == "color") {
    if (e.type == "spinner") {
      // it is drawn in the color of the appearance
      NSColor* c = [toColor(value) colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
      e.view.appearance = c ? [NSAppearance appearanceNamed:c.brightnessComponent > 0.6 && c.saturationComponent < 0.5 ? NSAppearanceNameDarkAqua : NSAppearanceNameAqua] : nil;
    } else if (e.type == "icon") {
      ((LNIcon*)e.view).color = toColor(value);
      e.view.needsDisplay = YES;
    }
  } else if (name == "testID") {
    e.view.accessibilityIdentifier = toNS(value);
  }
}

void MacHost::listen(int node, const std::string& event) {
  Entry& e = views_.at(node);
  if (e.module && event != "touch" && event != "press" && event != "longPress") {
    if ([e.view respondsToSelector:@selector(listen:)]) [(id<LNModuleView>)e.view listen:toNS(event)];
    return;
  }
  LNTarget* target = e.target;
  LNView* own = [e.view isKindOfClass:LNView.class] ? (LNView*)e.view : nil;
  if (event == "press") {
    if (e.type == "button") target.onAction = ^(id) { emit(node, "press", {}); };
    else own.onPress = ^{ emit(node, "press", {}); };
  } else if (event == "hover") {
    own.onHover = ^(BOOL inside) { emit(node, "hover", (bool)inside); };
  } else if (event == "wheel") {
    own.onWheel = ^(NSString* text) { emit(node, "wheel", fromNS(text)); };
  } else if (event == "spanPress") {
    own.onSpan = ^(int id) { emit(node, "spanPress", (double)id); };
  } else if (event == "overscroll") {
    ((LNScroll*)e.view).onPull = ^(double distance) { emit(node, "overscroll", distance); };
  } else if (event == "longPress") {
    own.onLongPress = ^{ emit(node, "longPress", {}); };
  } else if (event == "touch") {
    own.onTouch = ^(NSString* text) { emit(node, "touch", fromNS(text)); };
  } else if (event == "valueChange") {
    if (e.type == "slider") target.onAction = ^(id sender) { emit(node, "valueChange", ((NSSlider*)sender).doubleValue); };
    else target.onAction = ^(id sender) { emit(node, "valueChange", ((NSSwitch*)sender).state == NSControlStateValueOn); };
  } else if (event == "page" || event == "scroll") {
    NSClipView* clip = ((NSScrollView*)e.view).contentView;
    clip.postsBoundsChangedNotifications = YES;
    __weak NSScrollView* scroll = (NSScrollView*)e.view;
    const bool page = event == "page";
    [target.observers addObject:[NSNotificationCenter.defaultCenter addObserverForName:NSViewBoundsDidChangeNotification object:clip queue:nil usingBlock:^(NSNotification*) {
      auto it = views_.find(node);
      if (it == views_.end() || it->second.frame.width <= 0) return;
      NSScrollView* s = scroll;
      if (!page) {
        const CGRect b = s.contentView.bounds;
        emit(node, "scroll", point(b.origin.x, b.origin.y) + "," + point(s.documentView.frame.size.width, s.documentView.frame.size.height) + "," + point(b.size.width, b.size.height));
        return;
      }
      const int now = (int)lround(s.contentView.bounds.origin.x / it->second.frame.width);
      // a move that the app asked for isn't reported on its way
      if (it->second.pageTarget >= 0) {
        if (now == it->second.pageTarget) it->second.pageTarget = -1;
        return;
      }
      if (now == it->second.page) return;
      it->second.page = now;
      emit(node, "page", (double)now);
    }]];
    if (!page) return;
    [target.observers addObject:[NSNotificationCenter.defaultCenter addObserverForName:NSScrollViewWillStartLiveScrollNotification object:scroll queue:nil usingBlock:^(NSNotification*) {
      auto it = views_.find(node);
      if (it != views_.end()) it->second.pageTarget = -1;
    }]];
    [target.observers addObject:[NSNotificationCenter.defaultCenter addObserverForName:NSScrollViewDidEndLiveScrollNotification object:scroll queue:nil usingBlock:^(NSNotification*) {
      auto it = views_.find(node);
      if (it != views_.end() && it->second.paging) scrollToPage(it->second, true);
    }]];
  } else if (event == "changeText") {
    target.onText = ^(NSString* text) { emit(node, "changeText", fromNS(text)); };
  } else if (event == "submit") {
    target.onSubmit = ^(NSString* text) { emit(node, "submit", fromNS(text)); };
  } else if (event == "focus" || event == "blur") {
    if (!target.onFocus) target.onFocus = ^(BOOL on) { emit(node, on ? "focus" : "blur", {}); };
  } else if (event == "message") {
    target.onMessage = ^(NSString* text) { emit(node, "message", fromNS(text)); };
  } else if (event == "load" && e.type == "webview") {
    target.onLoad = ^(NSString* url) { emit(node, "load", fromNS(url)); };
  } else if (event == "contentSize") {
    e.contentSizeOn = true;
    target.onEdit = ^{ sendContentSize(node); };
    sendContentSize(node);
  } else if ((event == "progress" || event == "buffering") && e.type == "video") {
    LNVideo* video = (LNVideo*)e.view;
    if (!video.playerWatch) video.playerWatch = [[LNPlayerWatch alloc] initWithPlayer:video.player];
    if (event == "progress") {
      video.playerWatch.onProgress = ^(double position, double duration) {
        char text[64];
        std::snprintf(text, sizeof text, "%.3f,%.3f", position, duration);
        emit(node, "progress", std::string(text));
      };
    } else {
      video.playerWatch.onBuffering = ^(BOOL waiting) { emit(node, "buffering", (bool)waiting); };
    }
  }
}

// The size that the text of an input needs, with its own insets: for a text area the height of all its lines.
void MacHost::sendContentSize(int node) {
  Entry& own = views_.at(node);
  if (!own.contentSizeOn || own.contentSizeDue) return;
  own.contentSizeDue = true;
  // after the change has been laid out
  dispatch_async(dispatch_get_main_queue(), ^{
    auto it = views_.find(node);
    if (it == views_.end()) return;
    Entry& e = it->second;
    e.contentSizeDue = false;
    CGFloat width = e.frame.width, height = 0;
    if (e.area) {
      NSScrollView* scroll = (NSScrollView*)e.view;
      [scroll layoutSubtreeIfNeeded];
      NSLayoutManager* layout = e.area.layoutManager;
      [layout ensureLayoutForTextContainer:e.area.textContainer];
      const NSSize border = [NSScrollView frameSizeForContentSize:NSZeroSize horizontalScrollerClass:nil verticalScrollerClass:nil borderType:scroll.borderType controlSize:NSControlSizeRegular scrollerStyle:NSScrollerStyleOverlay];
      height = [layout usedRectForTextContainer:e.area.textContainer].size.height + e.area.textContainerInset.height * 2 + border.height;
    } else if (e.type == "input") {
      const NSSize s = [e.label.cell cellSizeForBounds:NSMakeRect(0, 0, CGFLOAT_MAX, CGFLOAT_MAX)];
      width = MAX(width, s.width);
      height = MAX(s.height, e.label.intrinsicContentSize.height);
    } else {
      return;
    }
    const std::string size = point(ceil(width), ceil(height));
    if (size == e.contentSize) return;
    e.contentSize = size;
    emit(node, "contentSize", size);
  });
}

void MacHost::layoutLabel(Entry& e) {
  if (e.area) {
    NSTextField* label = ((LNTarget*)e.target).placeholder;
    const CGFloat left = e.area.textContainer.lineFragmentPadding - 2;
    label.frame = NSMakeRect(left, 0, MAX(0, e.frame.width - left * 2), MAX(0, e.frame.height));
    return;
  }
  if (e.type != "text") return;
  const Insets& p = e.padding;
  // a label cell has 2pt of its own on each side
  e.label.frame = NSMakeRect(p.left - 2, p.top, MAX(0, e.frame.width - p.left - p.right) + 4, MAX(0, e.frame.height - p.top - p.bottom));
}

void MacHost::setPadding(int node, const Insets& padding) {
  Entry& e = views_.at(node);
  e.padding = padding;
  layoutLabel(e);
}

void MacHost::setFrame(int node, const Rect& r) {
  Entry& e = views_.at(node);
  e.frame = r;
  place(e, false);
  if (e.radius > 0 || e.corners[0] >= 0 || e.corners[1] >= 0 || e.corners[2] >= 0 || e.corners[3] >= 0) updateCorners(e);
  else updateShadowPath(e.view.layer, e.view.bounds);
  layoutLabel(e);
  if (e.gradient) {
    [CATransaction begin];
    CATransaction.disableActions = YES;
    e.gradient.frame = e.view.bounds;
    [CATransaction commit];
  }
  e.border.frame = e.view.bounds; // a scroll view doesn't resize what isn't its own
  if (e.scale != 1 || e.rotate != 0 || e.scaleX != 1 || e.scaleY != 1 || e.rotateX != 0 || e.rotateY != 0) transform(e);
  if (e.type == "icon" || e.type == "image" || e.type == "canvas") e.view.needsDisplay = YES;
  if (e.label && [e.label isKindOfClass:LNLabel.class] && ((LNLabel*)e.label)->hasGradient) e.label.needsDisplay = YES;
  sendContentSize(node);
}

void MacHost::place(Entry& e, bool animated) {
  const NSRect r = NSMakeRect(e.frame.x + e.translateX, e.frame.y + e.translateY, e.frame.width, e.frame.height);
  if (!animated) {
    e.view.frame = r;
    return;
  }
  [NSAnimationContext beginGrouping];
  NSAnimationContext.currentContext.duration = e.transition / 1000;
  NSAnimationContext.currentContext.timingFunction = [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseOut];
  e.view.animator.frame = r;
  [NSAnimationContext endGrouping];
}

// The layer of a view turns around its corner, so move its middle there and back. As CSS: perspective(1000px)
// rotate(r) rotateX(x) rotateY(y) scale(s) scale(sx, sy), the first applied last.
void MacHost::transform(Entry& e) {
  const CGFloat w = e.frame.width / 2, h = e.frame.height / 2;
  const double rad = M_PI / 180;
  CATransform3D t = CATransform3DMakeTranslation(-w, -h, 0);
  t = CATransform3DConcat(t, CATransform3DMakeScale(e.scale * e.scaleX, e.scale * e.scaleY, 1));
  if (e.rotateY != 0) t = CATransform3DConcat(t, CATransform3DMakeRotation(e.rotateY * rad, 0, 1, 0));
  if (e.rotateX != 0) t = CATransform3DConcat(t, CATransform3DMakeRotation(e.rotateX * rad, 1, 0, 0));
  if (e.rotate != 0) t = CATransform3DConcat(t, CATransform3DMakeRotation(e.rotate * rad, 0, 0, 1));
  if (e.rotateX != 0 || e.rotateY != 0) {
    CATransform3D perspective = CATransform3DIdentity;
    perspective.m34 = -1.0 / 1000;
    t = CATransform3DConcat(t, perspective);
  }
  t = CATransform3DConcat(t, CATransform3DMakeTranslation(w, h, 0));
  if (![e.view.layer isKindOfClass:LNLayer.class]) return;
  LNLayer* layer = (LNLayer*)e.view.layer;
  if (e.transition > 0 && e.view.window) {
    CABasicAnimation* a = [CABasicAnimation animationWithKeyPath:@"transform"];
    a.fromValue = [NSValue valueWithCATransform3D:((CALayer*)layer.presentationLayer ?: layer).transform];
    a.duration = e.transition / 1000;
    a.timingFunction = [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseOut];
    [layer addAnimation:a forKey:@"transform"];
  }
  [layer setOwnTransform:t];
}

void MacHost::setTranslate(int node, float x, float y) {
  Entry& e = views_.at(node);
  const bool animated = e.translated && e.transition > 0;
  e.translated = true;
  if (x == e.translateX && y == e.translateY) return;
  e.translateX = x;
  e.translateY = y;
  place(e, animated);
}

void MacHost::scrollToPage(Entry& e, bool animated) {
  NSClipView* clip = ((NSScrollView*)e.view).contentView;
  const NSPoint to = NSMakePoint(e.page * e.frame.width, 0);
  if (clip.bounds.origin.x == to.x) return;
  e.pageTarget = e.page;
  if (animated && e.view.window) {
    [NSAnimationContext beginGrouping];
    NSAnimationContext.currentContext.duration = 0.25;
    [clip.animator setBoundsOrigin:to];
    [NSAnimationContext endGrouping];
  } else {
    [clip setBoundsOrigin:to];
  }
  [(NSScrollView*)e.view reflectScrolledClipView:clip];
}

void MacHost::scrollTo(int node, NSPoint to, bool animated) {
  Entry& e = views_.at(node);
  NSScrollView* s = (NSScrollView*)e.view;
  if (animated && s.window) {
    const int mine = ++e.scrolls;
    [NSAnimationContext
        runAnimationGroup:^(NSAnimationContext* context) {
          context.duration = 0.25;
          [s.contentView.animator setBoundsOrigin:to];
        }
        completionHandler:^{
          auto it = views_.find(node);
          if (it != views_.end() && it->second.scrolls == mine) rest(node);
        }];
  } else {
    [s.contentView setBoundsOrigin:to];
    rest(node);
  }
  [s reflectScrolledClipView:s.contentView];
}

// Scrolling has come to its end: to a stop.
void MacHost::rest(int node) {
  auto it = views_.find(node);
  if (it == views_.end() || it->second.snap <= 0) return;
  LNScroll* s = (LNScroll*)it->second.view;
  const NSRect b = s.contentView.bounds;
  const NSSize content = s.documentView.frame.size;
  const double snap = it->second.snap, at = s.horizontal ? b.origin.x : b.origin.y, max = MAX(0, s.horizontal ? content.width - b.size.width : content.height - b.size.height);
  const double to = MAX(0, MIN(round(at / snap) * snap, max));
  if (fabs(at - to) < 0.5) emit(node, "snap", round(at / snap));
  else scrollTo(node, s.horizontal ? NSMakePoint(to, b.origin.y) : NSMakePoint(b.origin.x, to), true);
}

void MacHost::setContentSize(int node, const Size& size) {
  Entry& e = views_.at(node);
  [e.container setFrameSize:NSMakeSize(size.width, size.height)];
  if (e.paging) scrollToPage(e, false);
}

Size MacHost::measure(int node, float maxWidth, float maxHeight) {
  Entry& e = views_.at(node);
  const float full = std::isfinite(maxWidth) ? maxWidth : 200;
  if (e.type == "text") {
    const CGFloat limit = std::isfinite(maxWidth) ? maxWidth + 4 : CGFLOAT_MAX;
    NSSize s = [e.label.cell cellSizeForBounds:NSMakeRect(0, 0, limit, CGFLOAT_MAX)];
    if (e.look.lines > 0) {
      NSFont* f = e.look.font();
      const double line = e.look.lineHeight > 0 ? e.look.lineHeight : ceil(f.ascender - f.descender + f.leading);
      s.height = MIN(s.height, line * e.look.lines + 1);
    }
    return {(float)ceil(MAX(0, s.width - 4)), (float)ceil(s.height)};
  }
  if (e.type == "input") return {full, (float)ceil(e.label.intrinsicContentSize.height)};
  if (e.type == "textarea") {
    [e.area.layoutManager ensureLayoutForTextContainer:e.area.textContainer];
    return {full, (float)MAX(40, ceil([e.area.layoutManager usedRectForTextContainer:e.area.textContainer].size.height) + 8)};
  }
  if (e.type == "slider") return {full, 24};
  if (e.type == "spinner") return ((NSProgressIndicator*)e.view).controlSize == NSControlSizeSmall ? Size{16, 16} : Size{32, 32};
  NSSize s = e.view.intrinsicContentSize;
  return {(float)ceil(s.width), (float)ceil(s.height)};
}

void MacHost::command(int node, const std::string& name, const Value& value) {
  Entry& e = views_.at(node);
  if (e.module) {
    if ([e.view respondsToSelector:@selector(command:value:)]) [(id<LNModuleView>)e.view command:toNS(name) value:toObject(value)];
    return;
  }
  if (name == "focus") [e.view.window makeFirstResponder:e.area ?: e.view];
  else if (name == "blur") [e.view.window makeFirstResponder:nil];
  else if (name == "scrollTo") {
    NSScrollView* s = (NSScrollView*)e.view;
    double x = 0, y = 0;
    int animated = 1;
    std::sscanf(toString(value).c_str(), "%lf,%lf,%d", &x, &y, &animated);
    const NSPoint to = NSMakePoint(MAX(0, MIN(x, s.documentView.frame.size.width - s.contentView.bounds.size.width)), MAX(0, MIN(y, s.documentView.frame.size.height - s.contentView.bounds.size.height)));
    scrollTo(node, to, animated != 0);
  } else if (name == "play") [((LNVideo*)e.view).player play];
  else if (name == "pause") [((LNVideo*)e.view).player pause];
  else if (name == "seek") {
    LNVideo* video = (LNVideo*)e.view;
    [video.player seekToTime:CMTimeMakeWithSeconds(toNumber(value), 600) toleranceBefore:kCMTimeZero toleranceAfter:kCMTimeZero completionHandler:^(BOOL done) {
      if (done) dispatch_async(dispatch_get_main_queue(), ^{ [video.playerWatch progressNow]; });
    }];
  } else if (name == "fullscreen") [(LNVideo*)e.view fullScreen:isNull(value) || toBool(value)];
  else if (name == "eval") [(WKWebView*)e.view evaluateJavaScript:toNS(value) completionHandler:nil];
}

void MacHost::draw(int node, Bytes commands, const std::string& texts) {
  LNCanvas* canvas = (LNCanvas*)views_.at(node).view;
  canvas->drawing = Drawing::make(commands, texts);
  canvas.needsDisplay = YES;
}

void MacHost::requestFrame() {
  if (frames_) return;
  // a display link of the window needs macOS 14. The time that a frame takes counts: the next one begins 1/60 s after it began
  static double began = 0;
  const double wait = std::max(0.001, std::min(1 / 60.0, began + 1 / 60.0 - CACurrentMediaTime()));
  frames_ = [NSTimer timerWithTimeInterval:wait repeats:NO block:^(NSTimer*) {
    frames_ = nil;
    began = CACurrentMediaTime();
    if (runtime_) runtime_->frame(CACurrentMediaTime() * 1000);
  }];
  [NSRunLoop.mainRunLoop addTimer:frames_ forMode:NSRunLoopCommonModes];
}

CGPoint MacHost::positionInWindow(int node) {
  NSView* view = views_.at(node).view;
  return [view convertPoint:NSZeroPoint toView:view.window.contentView];
}

LNPlatformController* MacHost::controllerForModules() { return views_.at(Runtime::kRoot).view.window; }

bool MacHost::callPlatform(int call, const std::string& name, const Args& a) {
  if (name == "clipboard.set") {
    [NSPasteboard.generalPasteboard clearContents];
    [NSPasteboard.generalPasteboard setString:toNS(arg(a, 0)) forType:NSPasteboardTypeString];
    answer(call, true, {});
  } else if (name == "clipboard.get") {
    answer(call, true, fromNS([NSPasteboard.generalPasteboard stringForType:NSPasteboardTypeString] ?: [NSPasteboard.generalPasteboard stringForType:NSPasteboardTypeURL] ?: @""));
  } else if (name == "link.open") {
    NSURL* url = [NSURL URLWithString:toNS(arg(a, 0))];
    const bool ok = url && [NSWorkspace.sharedWorkspace openURL:url];
    answer(call, ok, ok ? Value() : Value(std::string("cannot open")));
  } else if (name == "link.canOpen") {
    NSURL* url = [NSURL URLWithString:toNS(arg(a, 0))];
    answer(call, true, url && [NSWorkspace.sharedWorkspace URLForApplicationToOpenURL:url] != nil);
  } else if (name == "share") {
    NSMutableArray* items = [NSMutableArray array];
    if (toString(arg(a, 0)).size()) [items addObject:toNS(arg(a, 0))];
    if (toString(arg(a, 1)).size()) [items addObject:[NSURL URLWithString:toNS(arg(a, 1))] ?: toNS(arg(a, 1))];
    if (toString(arg(a, 2)).size()) [items addObject:[NSURL fileURLWithPath:toNS(arg(a, 2))]];
    NSView* root = views_.at(Runtime::kRoot).view;
    const NSPoint p = [root convertPoint:root.window.mouseLocationOutsideOfEventStream fromView:nil];
    [[[NSSharingServicePicker alloc] initWithItems:items] showRelativeToRect:NSMakeRect(p.x, p.y, 1, 1) ofView:root preferredEdge:NSMinYEdge];
    answer(call, true, {});
  } else if (name == "haptics" || name == "orientation") {
    answer(call, true, {});
  } else if (name == "keepAwake") {
    if (toBool(arg(a, 0))) awake_ = [NSProcessInfo.processInfo beginActivityWithOptions:NSActivityIdleDisplaySleepDisabled reason:@"playing"];
    else if (awake_) {
      [NSProcessInfo.processInfo endActivity:awake_];
      awake_ = nil;
    }
    answer(call, true, {});
  } else if (name == "permission") {
    answer(call, true, std::string("granted"));
  } else if (name == "pick.image" || name == "pick.file") {
    NSOpenPanel* panel = [NSOpenPanel openPanel];
    panel.allowsMultipleSelection = toBool(arg(a, 1));
    panel.allowedContentTypes = name == "pick.image" ? @[ UTTypeImage ] : contentTypes(toString(arg(a, 0)));
    [panel beginSheetModalForWindow:views_.at(Runtime::kRoot).view.window completionHandler:^(NSModalResponse r) {
      NSMutableArray* paths = [NSMutableArray array];
      if (r == NSModalResponseOK)
        for (NSURL* url in panel.URLs) [paths addObject:url.path];
      answer(call, true, fromNS([paths componentsJoinedByString:@"\n"]));
    }];
  } else if (name == "save.image") {
    NSString* from = toNS(arg(a, 0));
    NSString* to = [NSSearchPathForDirectoriesInDomains(NSPicturesDirectory, NSUserDomainMask, YES).firstObject stringByAppendingPathComponent:from.lastPathComponent];
    NSError* error = nil;
    [NSFileManager.defaultManager removeItemAtPath:to error:nil];
    const bool ok = [NSFileManager.defaultManager copyItemAtPath:from toPath:to error:&error];
    answer(call, ok, ok ? Value(fromNS(to)) : Value(fromNS(error.localizedDescription)));
  } else if (name == "print") {
    // Preview prints anything
    const bool ok = [NSWorkspace.sharedWorkspace openURL:[NSURL fileURLWithPath:toNS(arg(a, 0))]];
    answer(call, ok, ok ? Value() : Value(std::string("cannot open")));
  } else {
    return false;
  }
  return true;
}

#if LUPINE_TESTING
Value MacHost::test(int node, const std::string& action, const Value& arg) {
  Entry& e = views_.at(node);
  auto text = [](NSString* s) -> Value { return std::string(s.UTF8String ?: ""); };
  if (action == "click") {
    // -performClick: shows the pressed state for a moment each time
    if (NSButton* button = [e.view isKindOfClass:NSButton.class] ? (NSButton*)e.view : nil) return button.enabled && [button sendAction:button.action to:button.target];
    if ([e.view isKindOfClass:LNView.class] && ((LNView*)e.view).onPress) ((LNView*)e.view).onPress();
    else return false;
    return true;
  }
  if (action == "longPress") return [e.view isKindOfClass:LNView.class] && ((LNView*)e.view).onLongPress ? (((LNView*)e.view).onLongPress(), Value(true)) : Value(false);
  if (action == "touch") return [e.view isKindOfClass:LNView.class] && ((LNView*)e.view).onTouch ? (((LNView*)e.view).onTouch(toNS(arg)), Value(true)) : Value(false);
  if (action == "tapText") { // "x,y"
    double x = 0, y = 0;
    std::sscanf(toString(arg).c_str(), "%lf,%lf", &x, &y);
    const int id = [(LNView*)e.view spanAt:NSMakePoint(x, y)];
    if (id >= 0) ((LNView*)e.view).onSpan(id);
    return id >= 0;
  }
  if (action == "finger") { // "down | move | up,x,y" in the view; a mouse
    static NSView* pressed;
    char type[8] = {};
    double x = 0, y = 0;
    std::sscanf(toString(arg).c_str(), "%7[a-z],%lf,%lf", type, &x, &y);
    NSWindow* window = e.view.window;
    const NSPoint at = [e.view convertPoint:NSMakePoint(x, y) toView:nil];
    const NSEventType kind = type[0] == 'd' ? NSEventTypeLeftMouseDown : type[0] == 'm' ? NSEventTypeLeftMouseDragged : NSEventTypeLeftMouseUp;
    NSEvent* event = [NSEvent mouseEventWithType:kind location:at modifierFlags:0 timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:window.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1];
    if (kind == NSEventTypeLeftMouseDown) pressed = [window.contentView hitTest:[window.contentView.superview convertPoint:at fromView:nil]];
    if (kind == NSEventTypeLeftMouseDown) [pressed mouseDown:event];
    else if (kind == NSEventTypeLeftMouseDragged) [pressed mouseDragged:event];
    else [pressed mouseUp:event];
    return pressed != nil;
  }
  if (action == "key") { // "code,modifiers", the code of the character
    int code = 0;
    char mods[8] = "";
    std::sscanf(toString(arg).c_str(), "%d,%7s", &code, mods);
    const std::string m = mods;
    const auto flag = [&](char c, NSEventModifierFlags f) { return m.find(c) == std::string::npos ? 0 : f; };
    NSString* text = [NSString stringWithFormat:@"%C", (unichar)code];
    [NSApp postEvent:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:flag('c', NSEventModifierFlagControl) | flag('m', NSEventModifierFlagCommand) | flag('a', NSEventModifierFlagOption) | flag('s', NSEventModifierFlagShift) timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:e.view.window.windowNumber context:nil characters:text charactersIgnoringModifiers:text isARepeat:NO keyCode:0] atStart:NO];
    return true;
  }
  if (action == "hover") {
    LNView* view = [e.view isKindOfClass:LNView.class] ? (LNView*)e.view : nil;
    if (!view.onHover || !view.trackingAreas.count) return false;
    toBool(arg) ? [view mouseEntered:[NSEvent new]] : [view mouseExited:[NSEvent new]];
    return true;
  }
  if (action == "minimize") return toBool(arg) ? [e.view.window miniaturize:nil] : [e.view.window deminiaturize:nil], Value(true);
  if (action == "deactivate") return [NSApp deactivate], Value(true);
  if (action == "wheel") { // points
    CGEventRef event = CGEventCreateScrollWheelEvent(nullptr, kCGScrollEventUnitPixel, 1, (int)toNumber(arg));
    [e.view scrollWheel:[NSEvent eventWithCGEvent:event]];
    CFRelease(event);
    return true;
  }
  if (action == "toggle") return [(NSSwitch*)e.view performClick:nil], true;
  if (action == "focus") return (bool)[e.view.window makeFirstResponder:e.area ?: e.label];
  if (action == "focused") return e.area ? e.view.window.firstResponder == e.area : e.label.currentEditor != nil;
  if (action == "caret") {
    NSText* editor = e.area ?: e.label.currentEditor;
    if (isNull(arg)) return editor ? (double)NSMaxRange(editor.selectedRange) : -1.0;
    editor.selectedRange = NSMakeRange(toInt(arg), 0);
    return true;
  }
  if (action == "type") {
    NSTextView* editor = e.area ?: (NSTextView*)e.label.currentEditor;
    if (!editor) return false;
    [editor insertText:toNS(arg) replacementRange:editor.selectedRange];
    return true;
  }
  if (action == "text") return text(e.type == "button" ? ((NSButton*)e.view).title : e.area ? e.area.string : e.label.stringValue);
  if (action == "fits")
    return (bool)([e.label.cell cellSizeForBounds:NSMakeRect(0, 0, e.label.frame.size.width, CGFLOAT_MAX)].height <= e.label.frame.size.height + 1);
  if (action == "value" && e.type == "slider") return ((NSSlider*)e.view).doubleValue;
  if (action == "value") return ((NSSwitch*)e.view).state == NSControlStateValueOn;
  if (action == "enabled") return (bool)((NSControl*)e.view).enabled;
  if (action == "loaded") return e.type == "image" && ((LNPicture*)e.view).picture != nil;
  if (action == "screenX") return (double)[e.view convertPoint:NSZeroPoint toView:nil].x;
  if (action == "screenY") return (double)[e.view convertPoint:NSZeroPoint toView:e.view.window.contentView].y;
  if (action == "blur") return (bool)[e.view.window makeFirstResponder:nil];
  if (action == "pixel") { // "x,y" in the view (before its transforms): what the window shows there
    double x = 0, y = 0;
    std::sscanf(toString(arg).c_str(), "%lf,%lf", &x, &y);
    NSWindow* window = e.view.window;
    if (!window) return std::string("0,0,0,0");
    // one picture of the window for all the questions of this turn of the app
    static CGImageRef shot = nullptr;
    if (!shot) {
      using Capture = CGImageRef (*)(CGRect, uint32_t, uint32_t, uint32_t);
      const auto capture = (Capture)dlsym(RTLD_DEFAULT, "CGWindowListCreateImage");
      shot = capture ? capture(CGRectNull, 1 << 3, (uint32_t)window.windowNumber, 1 | 1 << 4) : nullptr;
      if (shot) dispatch_async(dispatch_get_main_queue(), ^{
        CGImageRelease(shot);
        shot = nullptr;
      });
    }
    if (!shot) return std::string("0,0,0,0");
    const NSPoint p = [e.view convertPoint:NSMakePoint(x, y) toView:nil]; // from the bottom left of the window
    const NSSize size = window.frame.size;
    const double k = CGImageGetWidth(shot) / size.width;
    return pixelOf(shot, p.x * k, (size.height - p.y) * k);
  }
  if (action == "x") return (double)e.view.frame.origin.x;
  if (action == "y") return (double)e.view.frame.origin.y;
  if (action == "width") return (double)e.view.frame.size.width;
  if (action == "height") return (double)e.view.frame.size.height;
  if (action == "screenshot") {
    // The app's own window needs no screen recording permission. Newer SDKs don't declare this function any more.
    using Capture = CGImageRef (*)(CGRect, uint32_t, uint32_t, uint32_t);
    const auto capture = (Capture)dlsym(RTLD_DEFAULT, "CGWindowListCreateImage");
    CGImageRef image = capture ? capture(CGRectNull, 1 << 3, (uint32_t)e.view.window.windowNumber, 1 | 1 << 4) : nullptr;
    if (!image) return false;
    NSBitmapImageRep* rep = [[NSBitmapImageRep alloc] initWithCGImage:image];
    CGImageRelease(image);
    return (bool)[[rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:toNS(arg) atomically:YES];
  }
  if (action == "exit") exit(toInt(arg));
  return {};
}
#endif

} // namespace lupine
