#import "host.h"
#import <AVKit/AVKit.h>
#import <MobileCoreServices/MobileCoreServices.h>
#import <Photos/Photos.h>
#import <PhotosUI/PhotosUI.h>
#import <QuartzCore/QuartzCore.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#include <mach/mach.h>
#include <sys/resource.h>
#include <lupine/path.h>

// ---- views ----------------------------------------------------------------------------------------------------

// Follows every finger; it doesn't stop other gestures unless the view grabs touches.
@interface LNTouches : UIGestureRecognizer <UIGestureRecognizerDelegate>
@property(nonatomic, copy) void (^onTouch)(NSString* text);
@property(nonatomic) char grab;
@property(nonatomic) NSMutableArray<UITouch*>* active;
@end
@implementation LNTouches {
  CGPoint _from;
  BOOL _decided, _claimed;
}
- (BOOL)claims { return self.grab == 1 || _claimed; }
- (instancetype)init {
  if ((self = [super initWithTarget:nil action:nil])) {
    _active = [NSMutableArray array];
    self.delegate = self;
    self.cancelsTouchesInView = NO;
    self.delaysTouchesEnded = NO;
  }
  return self;
}
- (void)send:(NSString*)type touch:(UITouch*)touch {
  NSMutableArray* points = [NSMutableArray array];
  for (UITouch* t in _active) {
    const CGPoint p = [t locationInView:self.view], w = [t locationInView:nil];
    [points addObject:[NSString stringWithFormat:@"%lu,%.2f,%.2f,%.2f,%.2f", (unsigned long)(((uintptr_t)t >> 4) & 0xffffff), p.x, p.y, w.x, w.y]];
  }
  self.onTouch([NSString stringWithFormat:@"%@,%.0f,%lu|%@", type, touch.timestamp * 1000, (unsigned long)[_active indexOfObject:touch], [points componentsJoinedByString:@";"]]);
}
- (void)touchesBegan:(NSSet<UITouch*>*)touches withEvent:(UIEvent*)event {
  for (UITouch* t in touches) {
    [_active addObject:t];
    [self send:@"start" touch:t];
  }
  if (_active.count == 1) _from = [touches.anyObject locationInView:nil];
  if (self.claims && self.state == UIGestureRecognizerStatePossible) self.state = UIGestureRecognizerStateBegan;
}
- (void)touchesMoved:(NSSet<UITouch*>*)touches withEvent:(UIEvent*)event {
  for (UITouch* t in touches)
    if ([_active containsObject:t]) [self send:@"move" touch:t];
  const CGPoint p = [touches.anyObject locationInView:nil];
  const CGFloat dx = fabs(p.x - _from.x), dy = fabs(p.y - _from.y);
  if (self.grab > 1 && !_decided && MAX(dx, dy) > 5) { // a scroll view waits for 10
    _decided = YES;
    _claimed = (dx > dy) == (self.grab == 'x');
  }
  if (self.claims) self.state = self.state == UIGestureRecognizerStatePossible ? UIGestureRecognizerStateBegan : UIGestureRecognizerStateChanged;
}
- (void)finish:(NSSet<UITouch*>*)touches type:(NSString*)type {
  for (UITouch* t in touches) {
    if (![_active containsObject:t]) continue;
    [self send:type touch:t];
    [_active removeObject:t];
  }
  if (!_active.count) self.state = self.claims ? UIGestureRecognizerStateEnded : UIGestureRecognizerStateFailed;
}
- (void)touchesEnded:(NSSet<UITouch*>*)touches withEvent:(UIEvent*)event { [self finish:touches type:@"end"]; }
- (void)touchesCancelled:(NSSet<UITouch*>*)touches withEvent:(UIEvent*)event { [self finish:touches type:@"cancel"]; }
- (void)reset {
  [super reset];
  _decided = _claimed = NO;
  // another gesture has taken over
  for (UITouch* t in [_active copy]) {
    [self send:@"cancel" touch:t];
    [_active removeObject:t];
  }
}
- (BOOL)canPreventGestureRecognizer:(UIGestureRecognizer*)other { return self.claims && ![other isKindOfClass:LNTouches.class] && ![other isKindOfClass:UITapGestureRecognizer.class] && ![other isKindOfClass:UILongPressGestureRecognizer.class]; }
- (BOOL)canBePreventedByGestureRecognizer:(UIGestureRecognizer*)other { return !self.claims && [other isKindOfClass:UIPanGestureRecognizer.class]; }
- (BOOL)gestureRecognizer:(UIGestureRecognizer*)a shouldRecognizeSimultaneouslyWithGestureRecognizer:(UIGestureRecognizer*)b {
  return !self.claims || [b isKindOfClass:LNTouches.class] || [b isKindOfClass:UITapGestureRecognizer.class] || [b isKindOfClass:UILongPressGestureRecognizer.class];
}
@end

@interface LNView () <UIGestureRecognizerDelegate>
- (BOOL)pressSpanAt:(CGPoint)point;
@end
@implementation LNView {
  UITapGestureRecognizer* _tap;
  UITapGestureRecognizer* _spanTap;
  LNTouches* _touches;
  CGFloat _base;
}
- (instancetype)initWithFrame:(CGRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _feedback = YES;
    _base = 1;
  }
  return self;
}
- (void)setAlpha:(CGFloat)alpha {
  _base = alpha;
  [super setAlpha:alpha];
}
- (void)pressed:(BOOL)on {
  if (self.onPress && self.feedback) self.layer.opacity = on ? 0.6 * _base : _base;
}
- (void)touchesBegan:(NSSet*)touches withEvent:(UIEvent*)event {
  [super touchesBegan:touches withEvent:event];
  [self pressed:YES];
}
- (void)touchesEnded:(NSSet*)touches withEvent:(UIEvent*)event {
  [super touchesEnded:touches withEvent:event];
  [self pressed:NO];
}
- (void)touchesCancelled:(NSSet*)touches withEvent:(UIEvent*)event {
  [super touchesCancelled:touches withEvent:event];
  [self pressed:NO];
}
- (void)setOnPress:(void (^)(void))onPress {
  _onPress = [onPress copy];
  if (_tap) return;
  _tap = [[UITapGestureRecognizer alloc] initWithTarget:self action:@selector(tapped)];
  [self addGestureRecognizer:_tap];
}
- (void)tapped {
  if (self.onPress) self.onPress();
}
- (void)setOnSpan:(void (^)(int))onSpan {
  _onSpan = [onSpan copy];
  if (_spanTap) return;
  _spanTap = [[UITapGestureRecognizer alloc] initWithTarget:self action:@selector(spanTapped)];
  _spanTap.delegate = self;
  [self addGestureRecognizer:_spanTap];
}
- (int)spanAt:(CGPoint)point {
  UILabel* label = (UILabel*)self.subviews.firstObject;
  return lupine::spanAt(label.attributedText, label.bounds.size, (int)label.numberOfLines, [self convertPoint:point toView:label]);
}
// elsewhere the tap is for the text or for what is around it
- (BOOL)gestureRecognizer:(UIGestureRecognizer*)recognizer shouldReceiveTouch:(UITouch*)touch { return recognizer != _spanTap || [self spanAt:[touch locationInView:self]] >= 0; }
- (BOOL)gestureRecognizer:(UIGestureRecognizer*)a shouldBeRequiredToFailByGestureRecognizer:(UIGestureRecognizer*)b { return a == _spanTap && b == _tap; }
- (void)spanTapped { [self pressSpanAt:[_spanTap locationInView:self]]; }
- (BOOL)pressSpanAt:(CGPoint)point {
  const int id = [self spanAt:point];
  if (id >= 0) self.onSpan(id);
  return id >= 0;
}
- (void)setOnTouch:(void (^)(NSString*))onTouch {
  _onTouch = [onTouch copy];
  if (!_touches) {
    _touches = [LNTouches new];
    _touches.grab = _grab;
    self.multipleTouchEnabled = YES;
    [self addGestureRecognizer:_touches];
  }
  _touches.onTouch = onTouch;
}
- (void)setGrab:(char)grab {
  _grab = grab;
  _touches.grab = grab;
}
- (UIView*)hitTest:(CGPoint)point withEvent:(UIEvent*)event {
  UIView* hit = [super hitTest:point withEvent:event];
  return hit == self && self.boxNone ? nil : hit;
}
@end

// A label that is taller than its text shows it at the top.
@interface LNLabel : UILabel {
 @public
  lupine::GradientSpec gradient; // textGradient: the letters show it
  BOOL hasGradient;
}
@end
@implementation LNLabel
- (void)drawTextInRect:(CGRect)rect {
  rect.size.height = MIN(rect.size.height, [self textRectForBounds:rect limitedToNumberOfLines:self.numberOfLines].size.height);
  lupine::paintBacks(self.attributedText, rect.size, (int)self.numberOfLines, rect.origin);
  if (!hasGradient) return [super drawTextInRect:rect];
  // the letters, then the gradient only where they are; over the box of the text view, as background-clip: text
  CGContextRef c = UIGraphicsGetCurrentContext();
  CGContextBeginTransparencyLayer(c, nullptr);
  [super drawTextInRect:rect];
  CGContextSaveGState(c);
  CGContextSetBlendMode(c, kCGBlendModeSourceIn);
  lupine::paintGradient(c, gradient, self.superview ? [self convertRect:self.superview.bounds fromView:self.superview] : self.bounds);
  CGContextRestoreGState(c);
  CGContextEndTransparencyLayer(c);
}
@end

// Draws a 24 x 24 path in one color.
@interface LNIcon : UIView
@property(nonatomic) BOOL fill;
@property(nonatomic) CGFloat strokeWidth;
@property(nonatomic) UIColor* color;
@property(nonatomic) UIBezierPath* path;
@end
@implementation LNIcon
+ (Class)layerClass { return CAShapeLayer.class; }
- (void)layoutSubviews {
  [super layoutSubviews];
  CAShapeLayer* layer = (CAShapeLayer*)self.layer;
  const CGFloat scale = MIN(self.bounds.size.width, self.bounds.size.height) / 24;
  UIBezierPath* path = [_path copy];
  [path applyTransform:CGAffineTransformMakeScale(scale, scale)];
  CGColorRef color = (_color ?: UIColor.labelColor).CGColor;
  [CATransaction begin];
  CATransaction.disableActions = YES;
  layer.path = path.CGPath;
  layer.fillColor = _fill ? color : nil;
  layer.strokeColor = _fill ? nil : color;
  layer.lineWidth = _strokeWidth * scale;
  layer.lineCap = kCALineCapRound;
  layer.lineJoin = kCALineJoinRound;
  [CATransaction commit];
}
@end

@interface LNCanvas : LNView {
 @public
  lupine::Drawing drawing;
}
@end
@implementation LNCanvas
- (instancetype)initWithFrame:(CGRect)frame {
  if ((self = [super initWithFrame:frame])) {
    self.opaque = NO;
    self.contentMode = UIViewContentModeRedraw;
  }
  return self;
}
- (void)drawRect:(CGRect)rect { lupine::paint(UIGraphicsGetCurrentContext(), drawing); }
@end

@interface LNPicture : LNView
@property(nonatomic) UIImageView* picture;
@property(nonatomic, copy) NSString* source;
@property(nonatomic) UIColor* tint;
@end
@implementation LNPicture
- (instancetype)initWithFrame:(CGRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _picture = [UIImageView new];
    _picture.contentMode = UIViewContentModeScaleAspectFill;
    _picture.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    self.clipsToBounds = YES;
    [self addSubview:_picture];
  }
  return self;
}
- (void)layoutSubviews {
  [super layoutSubviews];
  _picture.frame = self.bounds;
}
@end

@interface LNVideo : LNView
@property(nonatomic) AVPlayer* player;
@property(nonatomic) BOOL loop;
@property(nonatomic) LNItemWatch* watch;
@property(nonatomic) LNPlayerWatch* playerWatch;
@property(nonatomic, weak) AVPlayerViewController* full; // the system's player on the whole screen
@end
@implementation LNVideo
+ (Class)layerClass { return AVPlayerLayer.class; }
@end

@interface LNTarget : NSObject <UITextFieldDelegate, UITextViewDelegate, UIScrollViewDelegate, WKNavigationDelegate, WKScriptMessageHandler>
@property(nonatomic, copy) void (^onAction)(id sender);
@property(nonatomic, copy) void (^onText)(NSString* text);
@property(nonatomic, copy) void (^onSubmit)(NSString* text);
@property(nonatomic, copy) void (^onFocus)(BOOL on);
@property(nonatomic, copy) void (^onPage)(UIScrollView* scroll);
@property(nonatomic, copy) void (^onScroll)(UIScrollView* scroll);
@property(nonatomic, copy) void (^onSnap)(double index);
@property(nonatomic) CGFloat snap; // stops at multiples of it
@property(nonatomic, copy) void (^onMessage)(NSString* text);
@property(nonatomic, copy) void (^onLoad)(NSString* url);
@property(nonatomic, copy) void (^onLongPress)(void);
@property(nonatomic) UILabel* placeholder; // of a text area
@property(nonatomic) NSInteger maxLength;
@property(nonatomic) id observer;
@property(nonatomic, copy) void (^onEdit)(void); // any change of the text, for its size
@end
@implementation LNTarget
- (void)action:(id)sender {
  if (self.onAction) self.onAction(sender);
}
- (void)longPress:(UILongPressGestureRecognizer*)g {
  if (g.state == UIGestureRecognizerStateBegan && self.onLongPress) self.onLongPress();
}
- (void)scrollViewDidScroll:(UIScrollView*)scroll {
  if (self.onPage) self.onPage(scroll);
  if (self.onScroll) self.onScroll(scroll);
}
static BOOL sideways(UIScrollView* s) { return s.contentSize.width > s.bounds.size.width + 0.5; }
- (CGFloat)stop:(CGFloat)at in:(UIScrollView*)s {
  const CGFloat max = sideways(s) ? s.contentSize.width - s.bounds.size.width : s.contentSize.height - s.bounds.size.height;
  return MAX(0, MIN(round(at / _snap) * _snap, max));
}
- (void)scrollViewWillEndDragging:(UIScrollView*)s withVelocity:(CGPoint)velocity targetContentOffset:(inout CGPoint*)to {
  if (_snap <= 0) return;
  if (sideways(s)) to->x = [self stop:to->x in:s];
  else to->y = [self stop:to->y in:s];
}
- (void)rest:(UIScrollView*)s {
  if (_snap <= 0) return;
  const CGFloat at = sideways(s) ? s.contentOffset.x : s.contentOffset.y, to = [self stop:at in:s];
  if (fabs(at - to) > 0.5) [s setContentOffset:sideways(s) ? CGPointMake(to, s.contentOffset.y) : CGPointMake(s.contentOffset.x, to) animated:YES];
  else if (self.onSnap) self.onSnap(round(at / _snap));
}
- (void)scrollViewDidEndDecelerating:(UIScrollView*)s { [self rest:s]; }
- (void)scrollViewDidEndScrollingAnimation:(UIScrollView*)s { [self rest:s]; }
- (void)scrollViewDidEndDragging:(UIScrollView*)s willDecelerate:(BOOL)more {
  if (!more) [self rest:s];
}
- (void)textChanged:(UITextField*)field {
  // an input method is composing; the event comes again when it commits
  if (field.markedTextRange) return;
  if (self.maxLength > 0 && field.text.length > (NSUInteger)self.maxLength) field.text = [field.text substringToIndex:self.maxLength];
  if (self.onEdit) self.onEdit();
  if (self.onText) self.onText(field.text ?: @"");
}
- (BOOL)textFieldShouldReturn:(UITextField*)field {
  if (self.onSubmit) self.onSubmit(field.text ?: @"");
  else [field resignFirstResponder];
  return NO;
}
- (void)textFieldDidBeginEditing:(UITextField*)field { if (self.onFocus) self.onFocus(YES); }
- (void)textFieldDidEndEditing:(UITextField*)field { if (self.onFocus) self.onFocus(NO); }
- (void)textViewDidBeginEditing:(UITextView*)view { if (self.onFocus) self.onFocus(YES); }
- (void)textViewDidEndEditing:(UITextView*)view { if (self.onFocus) self.onFocus(NO); }
- (void)textViewDidChange:(UITextView*)view {
  self.placeholder.hidden = view.text.length > 0;
  if (self.onEdit) self.onEdit();
  if (view.markedTextRange) return;
  if (self.maxLength > 0 && view.text.length > (NSUInteger)self.maxLength) view.text = [view.text substringToIndex:self.maxLength];
  if (self.onText) self.onText(view.text ?: @"");
}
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

@interface LNFrames : NSObject
@property(nonatomic, copy) void (^onFrame)(void);
@property(nonatomic) CADisplayLink* link;
@property(nonatomic) BOOL wanted;
@end
@implementation LNFrames
// it goes on as long as somebody wants the next frame, and isn't paused and started again in each one
- (void)tick {
  self.wanted = NO;
  self.onFrame();
  if (!self.wanted) self.link.paused = YES;
}
@end

@interface LNPicker : NSObject <PHPickerViewControllerDelegate, UIDocumentPickerDelegate, UIImagePickerControllerDelegate, UINavigationControllerDelegate>
@property(nonatomic, copy) void (^done)(NSArray<NSString*>* paths);
@end
@implementation LNPicker
+ (NSString*)file:(NSString*)name {
  NSString* dir = [NSSearchPathForDirectoriesInDomains(NSCachesDirectory, NSUserDomainMask, YES).firstObject stringByAppendingPathComponent:@"picked"];
  [NSFileManager.defaultManager createDirectoryAtPath:dir withIntermediateDirectories:YES attributes:nil error:nil];
  return [dir stringByAppendingPathComponent:[NSString stringWithFormat:@"%@-%@", NSUUID.UUID.UUIDString, name]];
}
- (void)picker:(PHPickerViewController*)picker didFinishPicking:(NSArray<PHPickerResult*>*)results {
  [picker dismissViewControllerAnimated:YES completion:nil];
  // in the order they were chosen
  NSMutableArray* paths = [NSMutableArray array];
  for (NSUInteger i = 0; i < results.count; i++) [paths addObject:@""];
  dispatch_group_t group = dispatch_group_create();
  for (NSUInteger i = 0; i < results.count; i++) {
    PHPickerResult* r = results[i];
    dispatch_group_enter(group);
    [r.itemProvider loadDataRepresentationForTypeIdentifier:UTTypeImage.identifier completionHandler:^(NSData* data, NSError* error) {
      // as JPEG: HEIC isn't readable everywhere
      UIImage* image = data ? [UIImage imageWithData:data] : nil;
      NSData* jpeg = image ? UIImageJPEGRepresentation(image, 0.9) : nil;
      if (jpeg) {
        NSString* path = [LNPicker file:@"image.jpg"];
        [jpeg writeToFile:path atomically:YES];
        @synchronized(paths) { paths[i] = path; }
      }
      dispatch_group_leave(group);
    }];
  }
  dispatch_group_notify(group, dispatch_get_main_queue(), ^{
    [paths removeObject:@""];
    self.done(paths);
  });
}
- (void)imagePickerController:(UIImagePickerController*)picker didFinishPickingMediaWithInfo:(NSDictionary*)info {
  [picker dismissViewControllerAnimated:YES completion:nil];
  NSString* path = [LNPicker file:@"photo.jpg"];
  [UIImageJPEGRepresentation(info[UIImagePickerControllerOriginalImage], 0.9) writeToFile:path atomically:YES];
  self.done(@[ path ]);
}
- (void)imagePickerControllerDidCancel:(UIImagePickerController*)picker {
  [picker dismissViewControllerAnimated:YES completion:nil];
  self.done(@[]);
}
- (void)documentPicker:(UIDocumentPickerViewController*)picker didPickDocumentsAtURLs:(NSArray<NSURL*>*)urls {
  NSMutableArray* paths = [NSMutableArray array];
  for (NSURL* url in urls) {
    NSString* path = [LNPicker file:url.lastPathComponent];
    if ([NSFileManager.defaultManager copyItemAtPath:url.path toPath:path error:nil]) [paths addObject:path];
  }
  self.done(paths);
}
- (void)documentPickerWasCancelled:(UIDocumentPickerViewController*)picker { self.done(@[]); }
@end

namespace lupine {
namespace {

// Keep the caret where the user is, never touch a composition, never write the same text.
void setInputText(UIView<UITextInput>* field, NSString* current, NSString* text, void (^write)(NSString*)) {
  if (field.markedTextRange || [current isEqualToString:text]) return;
  UITextRange* selected = field.isFirstResponder ? field.selectedTextRange : nil;
  const NSInteger fromEnd = selected ? [field offsetFromPosition:selected.end toPosition:field.endOfDocument] : 0;
  write(text);
  if (!selected) return;
  UITextPosition* caret = [field positionFromPosition:field.endOfDocument offset:-fromEnd] ?: field.beginningOfDocument;
  field.selectedTextRange = [field textRangeFromPosition:caret toPosition:caret];
}

std::string point(CGFloat x, CGFloat y) {
  char text[64];
  std::snprintf(text, sizeof text, "%.2f,%.2f", x, y);
  return text;
}

} // namespace

IosHost::IosHost(UIView* root, UIViewController* controller) : controller_(controller) {
  Entry e;
  e.type = "view";
  e.view = root;
  views_[Runtime::kRoot] = e;
}

void IosHost::createView(int node, const std::string& type) {
  Entry e;
  e.type = type;
  LNTarget* target = [LNTarget new];
  e.target = target;
  if (type == "button") {
    UIButton* button = [UIButton buttonWithType:UIButtonTypeSystem];
    if (@available(iOS 15.0, *)) button.configuration = UIButtonConfiguration.grayButtonConfiguration;
    [button addTarget:target action:@selector(action:) forControlEvents:UIControlEventTouchUpInside];
    e.view = button;
  } else if (type == "switch") {
    UISwitch* control = [UISwitch new];
    [control addTarget:target action:@selector(action:) forControlEvents:UIControlEventValueChanged];
    e.view = control;
  } else if (type == "input") {
    UITextField* field = [UITextField new];
    field.borderStyle = UITextBorderStyleRoundedRect;
    field.delegate = target;
    field.autocapitalizationType = UITextAutocapitalizationTypeNone;
    field.autocorrectionType = UITextAutocorrectionTypeNo;
    [field addTarget:target action:@selector(textChanged:) forControlEvents:UIControlEventEditingChanged];
    e.field = field;
    e.view = field;
    e.look.size = 16;
  } else if (type == "textarea") {
    UITextView* area = [UITextView new];
    area.delegate = target;
    area.backgroundColor = UIColor.clearColor;
    area.layer.borderColor = UIColor.systemGray4Color.CGColor;
    area.layer.borderWidth = 1;
    area.layer.cornerRadius = 6;
    target.placeholder = [UILabel new];
    target.placeholder.textColor = UIColor.placeholderTextColor;
    target.placeholder.numberOfLines = 0;
    [area addSubview:target.placeholder];
    e.area = area;
    e.view = area;
    e.look.size = 16;
  } else if (type == "slider") {
    UISlider* slider = [UISlider new];
    [slider addTarget:target action:@selector(action:) forControlEvents:UIControlEventValueChanged];
    e.view = slider;
  } else if (type == "icon") {
    LNIcon* icon = [LNIcon new];
    icon.strokeWidth = 2;
    icon.userInteractionEnabled = NO;
    e.view = icon;
  } else if (type == "scroll") {
    UIScrollView* scroll = [UIScrollView new];
    scroll.delegate = target;
    scroll.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentNever;
    scroll.keyboardDismissMode = UIScrollViewKeyboardDismissModeInteractive;
    e.view = scroll;
  } else if (type == "image") {
    e.view = [LNPicture new];
  } else if (type == "canvas") {
    e.view = [LNCanvas new];
  } else if (type == "spinner") {
    UIActivityIndicatorView* spinner = [[UIActivityIndicatorView alloc] initWithActivityIndicatorStyle:UIActivityIndicatorViewStyleMedium];
    [spinner startAnimating];
    e.view = spinner;
  } else if (type == "webview") {
    WKWebViewConfiguration* config = [WKWebViewConfiguration new];
    config.allowsInlineMediaPlayback = YES;
    [config.userContentController addScriptMessageHandler:target name:@"lupine"];
    [config.userContentController addUserScript:[[WKUserScript alloc] initWithSource:@"window.lupine={postMessage:t=>webkit.messageHandlers.lupine.postMessage(String(t))}" injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];
    WKWebView* web = [[WKWebView alloc] initWithFrame:CGRectZero configuration:config];
    web.navigationDelegate = target;
    e.view = web;
  } else if (type == "video") {
    LNVideo* video = [LNVideo new];
    video.player = [AVPlayer new];
    ((AVPlayerLayer*)video.layer).player = video.player;
    ((AVPlayerLayer*)video.layer).videoGravity = AVLayerVideoGravityResizeAspect;
    e.view = video;
  } else if (type.find('.') != std::string::npos && (e.view = moduleView(node, type))) {
    e.module = true;
  } else {
    e.view = [LNView new];
    if (type == "text") {
      e.label = [LNLabel new];
      e.label.numberOfLines = 0;
      [e.view addSubview:e.label];
    }
  }
  views_[node] = e;
  updateText(views_[node]);
}

void IosHost::destroyView(int node) {
  auto it = views_.find(node);
  if (it == views_.end()) return;
  LNTarget* target = it->second.target;
  target.onAction = nil;
  target.onText = nil;
  target.onSubmit = nil;
  target.onFocus = nil;
  target.onPage = nil;
  target.onScroll = nil;
  target.onSnap = nil;
  target.onMessage = nil;
  target.onLoad = nil;
  target.onLongPress = nil;
  if (target.observer) [NSNotificationCenter.defaultCenter removeObserver:target.observer];
  if (it->second.module && [it->second.view respondsToSelector:@selector(removed)]) [(id<LNModuleView>)it->second.view removed];
  target.onEdit = nil;
  if ([it->second.view isKindOfClass:LNVideo.class]) {
    LNVideo* video = (LNVideo*)it->second.view;
    [video.playerWatch stop];
    [video.full.presentingViewController dismissViewControllerAnimated:NO completion:nil];
    [video.player pause];
  }
  if ([it->second.view isKindOfClass:WKWebView.class]) [((WKWebView*)it->second.view).configuration.userContentController removeScriptMessageHandlerForName:@"lupine"];
  views_.erase(it);
}

void IosHost::insertView(int parent, int child, int index) {
  Entry& p = views_.at(parent);
  // labels, pictures and gradients of the parent itself come first
  NSInteger own = p.type == "view" || p.type == "scroll" ? 0 : (NSInteger)p.view.subviews.count;
  if (p.type == "scroll") {
    // the scroll indicators and the refresh control are subviews too
    UIView* view = views_.at(child).view;
    NSMutableArray* content = [NSMutableArray array];
    for (UIView* v in p.view.subviews)
      if (v.tag == 7777 && v != view) [content addObject:v];
    view.tag = 7777;
    if (index < (int)content.count) [p.view insertSubview:view belowSubview:content[index]];
    else if (content.count) [p.view insertSubview:view aboveSubview:content.lastObject];
    else [p.view insertSubview:view atIndex:0];
    return;
  }
  // a subview of the same parent is moved, without leaving the window (focus is kept)
  [p.view insertSubview:views_.at(child).view atIndex:own + index];
}

void IosHost::detachView(int, int child) { [views_.at(child).view removeFromSuperview]; }

void IosHost::updateText(Entry& e) {
  if (e.label) {
    e.label.attributedText = e.look.attributed();
    e.label.numberOfLines = e.look.lines;
  } else if (e.field || e.area) {
    UIFont* font = e.look.font();
    const NSTextAlignment align = e.look.align == "center" ? NSTextAlignmentCenter : e.look.align == "right" ? NSTextAlignmentRight : NSTextAlignmentNatural;
    if (e.field) {
      e.field.font = font;
      e.field.textColor = e.look.color ?: UIColor.labelColor;
      e.field.textAlignment = align;
    } else {
      e.area.font = font;
      e.area.textColor = e.look.color ?: UIColor.labelColor;
      e.area.textAlignment = align;
      ((LNTarget*)e.target).placeholder.font = font;
    }
  } else if (e.type == "button") {
    if (@available(iOS 15.0, *)) {
      UIButton* button = (UIButton*)e.view;
      UIButtonConfiguration* config = [button.configuration copy];
      UIFont* font = e.look.family.empty() && e.look.size == 14 && e.look.weight == 400 ? nil : e.look.font();
      UIColor* color = e.look.color;
      config.titleTextAttributesTransformer = ^(NSDictionary* look) {
        NSMutableDictionary* own = [look mutableCopy];
        if (font) own[NSFontAttributeName] = font;
        if (color) own[NSForegroundColorAttributeName] = color;
        return own;
      };
      button.configuration = config;
    }
  }
}

void IosHost::fontsChanged() {
  for (auto& entry : views_) updateText(entry.second);
}

void IosHost::updatePlaceholder(Entry& e) {
  if (e.area) {
    UILabel* label = ((LNTarget*)e.target).placeholder;
    label.text = toNS(e.placeholder);
    if (e.placeholderColor) label.textColor = e.placeholderColor;
    layoutLabel(e);
  } else if (e.placeholderColor) {
    e.field.attributedPlaceholder = [[NSAttributedString alloc] initWithString:toNS(e.placeholder) attributes:@{NSForegroundColorAttributeName : e.placeholderColor}];
  } else {
    e.field.placeholder = toNS(e.placeholder);
  }
}

void IosHost::updateCorners(Entry& e) {
  CALayer* layer = e.view.layer;
  double radius = e.radius;
  CACornerMask mask = 0;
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
}

void IosHost::setSource(int node, const std::string& src) {
  Entry& e = views_.at(node);
  e.src = src;
  if (e.type == "image") {
    LNPicture* view = (LNPicture*)e.view;
    NSString* source = [toNS(src) stringByAppendingFormat:@"\n%@", toNS(e.headers)];
    view.source = source;
    if (src.empty()) {
      view.picture.image = nil;
      return;
    }
    loadImage(toNS(src), toNS(e.headers), ^(CGImageRef image, NSString* error) {
      auto it = views_.find(node);
      if (it == views_.end() || ![view.source isEqualToString:source]) return;
      UIImage* picture = image ? [UIImage imageWithCGImage:image scale:1 orientation:UIImageOrientationUp] : nil;
      view.picture.image = view.tint ? [picture imageWithRenderingMode:UIImageRenderingModeAlwaysTemplate] : picture;
      if (image) emit(node, "load", point(CGImageGetWidth(image), CGImageGetHeight(image)));
      else emit(node, "error", fromNS(error));
    });
  } else if (e.type == "webview") {
    NSString* text = toNS(src);
    NSURL* url = [text hasPrefix:@"asset:/"] ? [NSURL fileURLWithPath:[NSBundle.mainBundle.resourcePath stringByAppendingPathComponent:[text substringFromIndex:7]]]
        : [text hasPrefix:@"/"] ? [NSURL fileURLWithPath:text] : [NSURL URLWithString:text];
    if (url.fileURL) [(WKWebView*)e.view loadFileURL:url allowingReadAccessToURL:url.URLByDeletingLastPathComponent];
    else if (url) [(WKWebView*)e.view loadRequest:[NSURLRequest requestWithURL:url]];
  } else if (e.type == "video") {
    LNVideo* video = (LNVideo*)e.view;
    NSString* text = toNS(src);
    NSURL* url = [text hasPrefix:@"asset:/"] ? [NSURL fileURLWithPath:[NSBundle.mainBundle.resourcePath stringByAppendingPathComponent:[text substringFromIndex:7]]]
        : [text hasPrefix:@"/"] ? [NSURL fileURLWithPath:text] : [NSURL URLWithString:text];
    NSDictionary* options = e.headers.empty() ? nil : @{@"AVURLAssetHTTPHeaderFieldsKey" : parseHeaders(toNS(e.headers))};
    AVPlayerItem* item = url ? [AVPlayerItem playerItemWithAsset:[AVURLAsset URLAssetWithURL:url options:options]] : nil;
    [video.player replaceCurrentItemWithPlayerItem:item];
    LNTarget* target = e.target;
    if (target.observer) [NSNotificationCenter.defaultCenter removeObserver:target.observer];
    target.observer = [NSNotificationCenter.defaultCenter addObserverForName:AVPlayerItemDidPlayToEndTimeNotification object:item queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification*) {
      auto it = views_.find(node);
      if (it == views_.end()) return;
      if (it->second.loop) {
        [video.player seekToTime:kCMTimeZero];
        [video.player play];
      }
      emit(node, "end", {});
    }];
    video.watch = item ? [[LNItemWatch alloc] initWithItem:item done:^(CGSize size, NSString* error) {
      if (views_.find(node) == views_.end()) return;
      if (error) return emit(node, "error", fromNS(error));
      emit(node, "load", videoLoaded(size, item));
      [video.playerWatch progressNow];
    }] : nil;
    if (!e.paused) [video.player play];
  }
}

static void setRepeats(CALayer* layer, const std::string& text);

void IosHost::setProp(int node, const std::string& name, const Value& value) {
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
      [label setNeedsDisplay];
    }
  } else if (name == "title") {
    if (e.type == "button") {
      [UIView performWithoutAnimation:^{
        [(UIButton*)e.view setTitle:toNS(value) forState:UIControlStateNormal];
        [e.view layoutIfNeeded];
      }];
    }
  } else if (name == "value") {
    NSString* text = toNS(value);
    if (e.field) {
      UITextField* field = e.field;
      setInputText(field, field.text, text, ^(NSString* t) { field.text = t; });
      sendContentSize(node);
    } else if (e.area) {
      UITextView* area = e.area;
      setInputText(area, area.text, text, ^(NSString* t) { area.text = t; });
      ((LNTarget*)e.target).placeholder.hidden = area.text.length > 0;
      sendContentSize(node);
    } else if (e.type == "slider") {
      e.value = toNumber(value);
      if (!((UISlider*)e.view).tracking) ((UISlider*)e.view).value = e.value;
    } else if (e.type == "switch" && ((UISwitch*)e.view).on != toBool(value)) [(UISwitch*)e.view setOn:toBool(value) animated:YES];
  } else if (name == "min") {
    ((UISlider*)e.view).minimumValue = toNumber(value);
    ((UISlider*)e.view).value = e.value;
  } else if (name == "max") {
    ((UISlider*)e.view).maximumValue = toNumber(value, 1);
    ((UISlider*)e.view).value = e.value;
  } else if (name == "step") {
    e.step = toNumber(value);
  } else if (name == "path") {
    UIBezierPath* path = [UIBezierPath bezierPath];
    eachPathCommand(
        toString(value), [&](float x, float y) { [path moveToPoint:CGPointMake(x, y)]; },
        [&](float x, float y) { [path addLineToPoint:CGPointMake(x, y)]; },
        [&](float a, float b, float c, float d, float x, float y) {
          [path addCurveToPoint:CGPointMake(x, y) controlPoint1:CGPointMake(a, b) controlPoint2:CGPointMake(c, d)];
        },
        [&] { [path closePath]; });
    ((LNIcon*)e.view).path = path;
    [e.view setNeedsLayout];
  } else if (name == "fill") {
    ((LNIcon*)e.view).fill = toBool(value);
  } else if (name == "strokeWidth") {
    ((LNIcon*)e.view).strokeWidth = toNumber(value, 2);
  } else if (name == "src") {
    setSource(node, toString(value));
  } else if (name == "headers") {
    e.headers = toString(value);
    if (!e.src.empty()) setSource(node, std::string(e.src));
  } else if (name == "html") {
    [(WKWebView*)e.view loadHTMLString:toNS(value) baseURL:nil];
  } else if (name == "resizeMode") {
    const std::string& m = toString(value);
    if (e.type == "image") ((LNPicture*)e.view).picture.contentMode = m == "contain" ? UIViewContentModeScaleAspectFit : m == "stretch" ? UIViewContentModeScaleToFill : m == "center" ? UIViewContentModeCenter : UIViewContentModeScaleAspectFill;
    else if (e.type == "video") ((AVPlayerLayer*)layer).videoGravity = m == "cover" ? AVLayerVideoGravityResizeAspectFill : AVLayerVideoGravityResizeAspect;
  } else if (name == "tintColor") {
    LNPicture* view = (LNPicture*)e.view;
    view.tint = toColor(value);
    view.picture.tintColor = view.tint;
    view.picture.image = [view.picture.image imageWithRenderingMode:view.tint ? UIImageRenderingModeAlwaysTemplate : UIImageRenderingModeAlwaysOriginal];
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
    ((UIActivityIndicatorView*)e.view).activityIndicatorViewStyle = toString(value) == "large" ? UIActivityIndicatorViewStyleLarge : UIActivityIndicatorViewStyleMedium;
  } else if (name == "bare") {
    if (e.field) e.field.borderStyle = toBool(value) ? UITextBorderStyleNone : UITextBorderStyleRoundedRect;
    if (e.area) {
      layer.borderWidth = toBool(value) ? 0 : 1;
      e.area.textContainerInset = toBool(value) ? UIEdgeInsetsZero : UIEdgeInsetsMake(8, 4, 8, 4);
      e.area.textContainer.lineFragmentPadding = 0;
      layoutLabel(e);
    }
  } else if (name == "keyboardType") {
    const std::string& k = toString(value);
    const UIKeyboardType type = k == "number" ? UIKeyboardTypeNumberPad : k == "decimal" ? UIKeyboardTypeNumbersAndPunctuation : k == "email" ? UIKeyboardTypeEmailAddress : UIKeyboardTypeDefault;
    e.field.keyboardType = type;
    e.area.keyboardType = type;
  } else if (name == "returnKey") {
    const std::string& k = toString(value);
    e.field.returnKeyType = k == "search" ? UIReturnKeySearch : k == "send" ? UIReturnKeySend : k == "next" ? UIReturnKeyNext : k == "go" ? UIReturnKeyGo : UIReturnKeyDone;
  } else if (name == "maxLength") {
    ((LNTarget*)e.target).maxLength = toInt(value);
  } else if (name == "editable") {
    const bool on = isNull(value) || toBool(value);
    e.field.enabled = on;
    e.area.editable = on;
  } else if (name == "autoFocus") {
    UIView* view = e.view;
    if (toBool(value)) dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 300 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{ [view becomeFirstResponder]; });
  } else if (name == "placeholder") {
    e.placeholder = toString(value);
    updatePlaceholder(e);
  } else if (name == "placeholderColor") {
    e.placeholderColor = toColor(value);
    updatePlaceholder(e);
  } else if (name == "secureTextEntry") {
    e.field.secureTextEntry = toBool(value);
  } else if (name == "horizontal") {
    UIScrollView* scroll = (UIScrollView*)e.view;
    scroll.showsHorizontalScrollIndicator = NO;
    scroll.alwaysBounceVertical = NO;
  } else if (name == "paging") {
    ((UIScrollView*)e.view).pagingEnabled = toBool(value);
  } else if (name == "page") {
    e.page = toInt(value);
    [(UIScrollView*)e.view setContentOffset:CGPointMake(e.page * e.frame.width, 0) animated:e.view.window != nil];
  } else if (name == "scrollEnabled") {
    ((UIScrollView*)e.view).scrollEnabled = isNull(value) || toBool(value);
  } else if (name == "showsIndicator") {
    ((UIScrollView*)e.view).showsVerticalScrollIndicator = toBool(value);
    ((UIScrollView*)e.view).showsHorizontalScrollIndicator = toBool(value);
  } else if (name == "refreshing") {
    UIRefreshControl* refresh = ((UIScrollView*)e.view).refreshControl;
    if (!toBool(value)) [refresh endRefreshing];
    else if (refresh && !refresh.refreshing) [refresh beginRefreshing];
  } else if (name == "feedback") {
    if ([e.view isKindOfClass:LNView.class]) ((LNView*)e.view).feedback = toBool(value);
  } else if (name == "grabTouches") {
    if ([e.view isKindOfClass:LNView.class]) ((LNView*)e.view).grab = toBool(value) ? 1 : toString(value).empty() ? 0 : toString(value)[0];
  } else if (name == "pointerEvents") {
    e.view.userInteractionEnabled = toString(value) != "none";
    if ([e.view isKindOfClass:LNView.class]) ((LNView*)e.view).boxNone = toString(value) == "box-none";
  } else if (name == "snapInterval") {
    ((LNTarget*)e.target).snap = toNumber(value);
  } else if (name == "hidden") {
    e.view.hidden = toBool(value);
  } else if (name == "repeat") {
    setRepeats(e.view.layer, toString(value));
  } else if (name == "transition") {
    e.transition = toNumber(value);
  } else if (name == "overflow") {
    e.view.clipsToBounds = toString(value) == "hidden";
  } else if (name == "appearance") {
    if (onAppearance) onAppearance(toString(value) == "dark");
  } else if (name == "disabled") {
    if ([e.view isKindOfClass:UIControl.class]) ((UIControl*)e.view).enabled = !toBool(value);
  } else if (name == "backgroundColor") {
    e.view.backgroundColor = toColor(value);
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
      e.gradient.zPosition = -1; // stays behind what is inserted later
      [layer insertSublayer:e.gradient atIndex:0];
      updateCorners(e);
    }
  } else if (name == "boxShadow") {
    ShadowSpec s;
    const bool on = parseShadow(toString(value), s);
    layer.shadowOpacity = on ? 1 : 0;
    layer.shadowColor = s.color.CGColor;
    layer.shadowOffset = CGSizeMake(s.x, s.y);
    layer.shadowRadius = s.blur / 2;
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
    UIView* view = e.view;
    if (e.transition > 0 && view.window)
      [UIView animateWithDuration:e.transition / 1000 delay:0 options:UIViewAnimationOptionAllowUserInteraction animations:^{ view.alpha = alpha; } completion:nil];
    else view.alpha = alpha;
  } else if (name == "scale" || name == "rotate" || name == "scaleX" || name == "scaleY" || name == "rotateX" || name == "rotateY") {
    const bool scale = name.compare(0, 5, "scale") == 0;
    (name == "scale" ? e.scale : name == "scaleX" ? e.scaleX : name == "scaleY" ? e.scaleY : name == "rotate" ? e.rotate : name == "rotateX" ? e.rotateX : e.rotateY) = toNumber(value, scale ? 1 : 0);
    updateTransform(e, e.transition > 0 && e.view.window);
  } else if (name == "color") {
    if (e.type == "icon") {
      ((LNIcon*)e.view).color = toColor(value) ?: UIColor.labelColor;
      [e.view setNeedsLayout];
    } else if (e.type == "spinner") ((UIActivityIndicatorView*)e.view).color = toColor(value);
  } else if (name == "testID") {
    e.view.accessibilityIdentifier = toNS(value);
  }
}

void IosHost::listen(int node, const std::string& event) {
  Entry& e = views_.at(node);
  if (e.module && event != "touch" && event != "press" && event != "longPress") {
    if ([e.view respondsToSelector:@selector(listen:)]) [(id<LNModuleView>)e.view listen:toNS(event)];
    return;
  }
  LNTarget* target = e.target;
  if (event == "press") {
    if (e.type == "button") target.onAction = ^(id) { emit(node, "press", {}); };
    else if ([e.view isKindOfClass:LNView.class]) ((LNView*)e.view).onPress = ^{ emit(node, "press", {}); };
  } else if (event == "spanPress") {
    ((LNView*)e.view).onSpan = ^(int id) { emit(node, "spanPress", (double)id); };
  } else if (event == "longPress") {
    [e.view addGestureRecognizer:[[UILongPressGestureRecognizer alloc] initWithTarget:target action:@selector(longPress:)]];
    target.onLongPress = ^{ emit(node, "longPress", {}); };
  } else if (event == "touch") {
    if ([e.view isKindOfClass:LNView.class]) ((LNView*)e.view).onTouch = ^(NSString* text) { emit(node, "touch", fromNS(text)); };
  } else if (event == "valueChange") {
    if (e.type == "slider") {
      target.onAction = ^(id sender) {
        UISlider* slider = sender;
        auto it = views_.find(node);
        const double step = it == views_.end() ? 0 : it->second.step;
        double v = slider.value;
        if (step > 0) v = slider.minimumValue + round((v - slider.minimumValue) / step) * step;
        emit(node, "valueChange", v);
      };
    } else {
      target.onAction = ^(id sender) { emit(node, "valueChange", (bool)((UISwitch*)sender).on); };
    }
  } else if (event == "page") {
    target.onPage = ^(UIScrollView* scroll) {
      auto it = views_.find(node);
      // a move that the app asked for isn't reported on its way
      if (it == views_.end() || scroll.bounds.size.width <= 0 || !(scroll.dragging || scroll.decelerating)) return;
      const int page = (int)lround(scroll.contentOffset.x / scroll.bounds.size.width);
      if (page == it->second.page) return;
      it->second.page = page;
      emit(node, "page", (double)page);
    };
  } else if (event == "scroll") {
    target.onScroll = ^(UIScrollView* s) {
      emit(node, "scroll", point(s.contentOffset.x, s.contentOffset.y) + "," + point(s.contentSize.width, s.contentSize.height) + "," + point(s.bounds.size.width, s.bounds.size.height));
    };
  } else if (event == "snap") {
    target.onSnap = ^(double index) { emit(node, "snap", index); };
  } else if (event == "refresh") {
    UIRefreshControl* refresh = [UIRefreshControl new];
    [refresh addTarget:target action:@selector(action:) forControlEvents:UIControlEventValueChanged];
    ((UIScrollView*)e.view).refreshControl = refresh;
    target.onAction = ^(id) { emit(node, "refresh", {}); };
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
void IosHost::sendContentSize(int node) {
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
      height = [e.area sizeThatFits:CGSizeMake(width, CGFLOAT_MAX)].height;
    } else if (e.field) {
      const CGSize s = [e.field sizeThatFits:CGSizeMake(CGFLOAT_MAX, CGFLOAT_MAX)];
      width = MAX(width, s.width);
      height = s.height;
    } else {
      return;
    }
    const std::string size = point(ceil(width), ceil(height));
    if (size == e.contentSize) return;
    e.contentSize = size;
    emit(node, "contentSize", size);
  });
}

void IosHost::layoutLabel(Entry& e) {
  const Insets& p = e.padding;
  e.label.frame = CGRectMake(p.left, p.top, MAX(0, e.frame.width - p.left - p.right), MAX(0, e.frame.height - p.top - p.bottom));
  if (e.area) {
    const UIEdgeInsets i = e.area.textContainerInset;
    UILabel* label = ((LNTarget*)e.target).placeholder;
    const CGSize s = [label sizeThatFits:CGSizeMake(MAX(0, e.frame.width - i.left - i.right), CGFLOAT_MAX)];
    label.frame = CGRectMake(i.left + e.area.textContainer.lineFragmentPadding, i.top, s.width, s.height);
  }
}

void IosHost::setPadding(int node, const Insets& padding) {
  Entry& e = views_.at(node);
  e.padding = padding;
  layoutLabel(e);
}

void IosHost::setFrame(int node, const Rect& r) {
  Entry& e = views_.at(node);
  e.frame = r;
  // not frame: the view may be transformed
  e.view.bounds = CGRectMake(e.view.bounds.origin.x, e.view.bounds.origin.y, r.width, r.height);
  e.view.center = CGPointMake(r.x + r.width / 2, r.y + r.height / 2);
  if (e.radius > 0 || e.corners[0] >= 0 || e.corners[1] >= 0 || e.corners[2] >= 0 || e.corners[3] >= 0) updateCorners(e);
  layoutLabel(e);
  if (e.gradient) {
    [CATransaction begin];
    CATransaction.disableActions = YES;
    e.gradient.frame = e.view.bounds;
    [CATransaction commit];
  }
  if (e.type == "icon") [e.view setNeedsLayout];
  if ([e.label isKindOfClass:LNLabel.class] && ((LNLabel*)e.label)->hasGradient) [e.label setNeedsDisplay];
  sendContentSize(node);
}

// As CSS: perspective(1000px) translate(x, y) rotate(r) rotateX(x) rotateY(y) scale(s) scale(sx, sy), the first applied
// last, around the middle of the view.
void IosHost::updateTransform(Entry& e, bool animated) {
  UIView* view = e.view;
  const double rad = M_PI / 180;
  CATransform3D t = CATransform3DMakeScale(e.scale * e.scaleX, e.scale * e.scaleY, 1);
  if (e.rotateY != 0) t = CATransform3DConcat(t, CATransform3DMakeRotation(e.rotateY * rad, 0, 1, 0));
  if (e.rotateX != 0) t = CATransform3DConcat(t, CATransform3DMakeRotation(e.rotateX * rad, 1, 0, 0));
  if (e.rotate != 0) t = CATransform3DConcat(t, CATransform3DMakeRotation(e.rotate * rad, 0, 0, 1));
  t = CATransform3DConcat(t, CATransform3DMakeTranslation(e.translateX, e.translateY, 0));
  if (e.rotateX != 0 || e.rotateY != 0) {
    CATransform3D perspective = CATransform3DIdentity;
    perspective.m34 = -1.0 / 1000;
    t = CATransform3DConcat(t, perspective);
  }
  if (animated)
    [UIView animateWithDuration:e.transition / 1000 delay:0 options:UIViewAnimationOptionCurveEaseOut | UIViewAnimationOptionAllowUserInteraction animations:^{ view.transform3D = t; } completion:nil];
  else view.transform3D = t;
}

void IosHost::setTranslate(int node, float x, float y) {
  Entry& e = views_.at(node);
  const bool animated = e.translated && e.transition > 0 && e.view.window;
  e.translated = true;
  if (x == e.translateX && y == e.translateY) return;
  e.translateX = x;
  e.translateY = y;
  updateTransform(e, animated);
}

void IosHost::setContentSize(int node, const Size& size) {
  Entry& e = views_.at(node);
  UIScrollView* scroll = (UIScrollView*)e.view;
  scroll.contentSize = CGSizeMake(size.width, size.height);
  if (scroll.pagingEnabled && e.page > 0 && !scroll.dragging) scroll.contentOffset = CGPointMake(e.page * e.frame.width, 0);
}

Size IosHost::measure(int node, float maxWidth, float maxHeight) {
  Entry& e = views_.at(node);
  if (e.type == "text") {
    CGSize s = [e.label sizeThatFits:CGSizeMake(std::isfinite(maxWidth) ? maxWidth : CGFLOAT_MAX, CGFLOAT_MAX)];
    return {(float)ceil(s.width), (float)ceil(s.height)};
  }
  if (e.type == "textarea") {
    CGSize s = [e.area sizeThatFits:CGSizeMake(std::isfinite(maxWidth) ? maxWidth : 200, CGFLOAT_MAX)];
    return {std::isfinite(maxWidth) ? maxWidth : 200, (float)ceil(MAX(s.height, 40))};
  }
  CGSize s = e.view.intrinsicContentSize;
  if (e.type == "input" || e.type == "slider") return {std::isfinite(maxWidth) ? maxWidth : 200, (float)ceil(s.height)};
  return {(float)ceil(s.width), (float)ceil(s.height)};
}

// PROTOTYPE (native-bench "anim"): "prop,from,to,ms,mode,ease" moves for ever in Core Animation, without JavaScript and
// without the main thread (mode loop | alternate | once, ease linear | easeInOut; prop translateX | translateY | opacity |
// scale | rotate); "prop" alone stops it.
/** repeat (repeatText of animation.ts): "prop,from,to,ms,alternate,easing,offset,rest; ...". Core Animation runs it, in the
 * render server: no frames of the app. Transforms are added to those of the style. */
static void setRepeats(CALayer* layer, const std::string& text) {
  for (NSString* key in [layer.animationKeys copy])
    if ([key hasPrefix:@"lupine.repeat."]) [layer removeAnimationForKey:key];
  size_t at = 0;
  for (int i = 0; at < text.size(); i++) {
    size_t end = text.find(';', at);
    if (end == std::string::npos) end = text.size();
    const std::string spec = text.substr(at, end - at);
    at = end + 1;
    char prop[32] = {0}, ease[16] = "linear";
    double from = 0, to = 0, ms = 1, alternate = 0, offset = 0, rest = 0;
    if (std::sscanf(spec.c_str(), "%31[^,],%lf,%lf,%lf,%lf,%15[^,],%lf,%lf", prop, &from, &to, &ms, &alternate, ease, &offset, &rest) < 4) continue;
    const std::string p = prop, e = ease;
    NSString* path = p == "opacity" ? @"opacity" : p == "translateX" ? @"transform.translation.x" : p == "translateY" ? @"transform.translation.y"
        : p == "scale" ? @"transform.scale" : p == "scaleX" ? @"transform.scale.x" : p == "scaleY" ? @"transform.scale.y"
        : p == "rotate" ? @"transform.rotation.z" : nil;
    if (!path) continue;
    if (p == "rotate") from *= M_PI / 180, to *= M_PI / 180;
    // additive: Core Animation adds the value to that of the model, a scale too (measured: 1 + 1.01 for 1.01): what
    // it adds to a scale is how much more than 1 it is
    if (p == "scale" || p == "scaleX" || p == "scaleY") from -= 1, to -= 1;
    CABasicAnimation* a = [CABasicAnimation animationWithKeyPath:path];
    a.fromValue = @(from);
    a.toValue = @(to);
    a.duration = MAX(1.0, ms) / 1000;
    a.autoreverses = alternate != 0;
    a.additive = p != "opacity";
    a.timingFunction = [CAMediaTimingFunction functionWithName:e == "easeIn" ? kCAMediaTimingFunctionEaseIn : e == "easeOut" ? kCAMediaTimingFunctionEaseOut
        : e == "easeInOut" ? kCAMediaTimingFunctionEaseInEaseOut : kCAMediaTimingFunctionLinear];
    CAAnimation* run = a;
    if (rest > 0) {
      // at `from` for `rest`, then the pass: a group around it
      a.beginTime = rest / 1000;
      a.fillMode = kCAFillModeBackwards;
      CAAnimationGroup* g = [CAAnimationGroup animation];
      g.animations = @[ a ];
      g.duration = (rest + (alternate != 0 ? 2 : 1) * MAX(1.0, ms)) / 1000;
      run = g;
    }
    run.repeatCount = HUGE_VALF;
    run.timeOffset = offset / 1000;
    // it goes on after the app was in the background
    run.removedOnCompletion = NO;
    [layer addAnimation:run forKey:[NSString stringWithFormat:@"lupine.repeat.%d", i]];
  }
}

void IosHost::command(int node, const std::string& name, const Value& value) {
  Entry& e = views_.at(node);
  if (e.module) {
    if ([e.view respondsToSelector:@selector(command:value:)]) [(id<LNModuleView>)e.view command:toNS(name) value:toObject(value)];
    return;
  }
  if (name == "focus") [e.view becomeFirstResponder];
  else if (name == "blur") [e.view resignFirstResponder];
  else if (name == "scrollTo") {
    UIScrollView* s = (UIScrollView*)e.view;
    double x = 0, y = 0;
    int animated = 1;
    std::sscanf(toString(value).c_str(), "%lf,%lf,%d", &x, &y, &animated);
    x = MAX(0, MIN(x, s.contentSize.width - s.bounds.size.width));
    y = MAX(0, MIN(y, s.contentSize.height - s.bounds.size.height + s.contentInset.bottom));
    [s setContentOffset:CGPointMake(x, y) animated:animated != 0];
    if (!animated) [(LNTarget*)e.target rest:s];
  } else if (name == "play") [((LNVideo*)e.view).player play];
  else if (name == "pause") [((LNVideo*)e.view).player pause];
  else if (name == "seek") {
    LNVideo* video = (LNVideo*)e.view;
    [video.player seekToTime:CMTimeMakeWithSeconds(toNumber(value), 600) toleranceBefore:kCMTimeZero toleranceAfter:kCMTimeZero completionHandler:^(BOOL done) {
      if (done) dispatch_async(dispatch_get_main_queue(), ^{ [video.playerWatch progressNow]; });
    }];
  } else if (name == "fullscreen") {
    LNVideo* video = (LNVideo*)e.view;
    UIViewController* controller = controller_;
    if (!(isNull(value) || toBool(value))) [video.full.presentingViewController dismissViewControllerAnimated:YES completion:nil];
    else if (!video.full.presentingViewController && controller) {
      AVPlayerViewController* full = [AVPlayerViewController new];
      full.player = video.player;
      full.modalPresentationStyle = UIModalPresentationFullScreen;
      video.full = full;
      UIViewController* top = controller;
      while (top.presentedViewController) top = top.presentedViewController;
      [top presentViewController:full animated:YES completion:nil];
    }
  } else if (name == "eval") [(WKWebView*)e.view evaluateJavaScript:toNS(value) completionHandler:nil];
}

void IosHost::draw(int node, Bytes commands, const std::string& texts) {
  LNCanvas* canvas = (LNCanvas*)views_.at(node).view;
  canvas->drawing = Drawing::make(commands, texts);
  [canvas setNeedsDisplay];
}

void IosHost::requestFrame() {
  LNFrames* frames = frames_;
  if (!frames) {
    frames_ = frames = [LNFrames new];
    frames.onFrame = ^{
      if (runtime_) runtime_->frame(CACurrentMediaTime() * 1000);
    };
    frames.link = [CADisplayLink displayLinkWithTarget:frames selector:@selector(tick)];
    [frames.link addToRunLoop:NSRunLoop.mainRunLoop forMode:NSRunLoopCommonModes];
  }
  frames.wanted = YES;
  frames.link.paused = NO;
}

// the top left corner of the view itself: bounds.origin, which is the scrolled offset of a UIScrollView (zero elsewhere)
CGPoint IosHost::positionInWindow(int node) {
  UIView* v = views_.at(node).view;
  return [v convertPoint:v.bounds.origin toView:nil];
}

LNPlatformController* IosHost::controllerForModules() { return controller_; }

// a link may be copied as an address alone, without a text; has… doesn't ask the user
static NSString* clipboardText() {
  UIPasteboard* board = UIPasteboard.generalPasteboard;
  NSString* text = board.hasStrings || !board.hasURLs ? board.string : nil;
  return text.length || !board.hasURLs ? text : board.URL.absoluteString;
}

bool IosHost::callPlatform(int call, const std::string& name, const Args& a) {
  UIViewController* controller = controller_;
  if (name == "clipboard.set") {
    UIPasteboard.generalPasteboard.string = toNS(arg(a, 0));
    answer(call, true, {});
  } else if (name == "clipboard.get") {
    // iOS asks the user before it gives the text, and the call waits so long: not on the main thread
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
      NSDate* start = NSDate.date;
      NSString* text = clipboardText();
      // empty although there is something: right after the question it sometimes isn't there yet
      if (!text.length && -start.timeIntervalSinceNow > 0.3 && (UIPasteboard.generalPasteboard.hasStrings || UIPasteboard.generalPasteboard.hasURLs)) {
        [NSThread sleepForTimeInterval:0.25];
        text = clipboardText();
      }
      dispatch_async(dispatch_get_main_queue(), ^{ answer(call, true, fromNS(text ?: @"")); });
    });
  } else if (name == "link.open") {
    NSURL* url = [NSURL URLWithString:toNS(arg(a, 0))];
    if (!url) return answer(call, false, std::string("bad url")), true;
    [UIApplication.sharedApplication openURL:url options:@{} completionHandler:^(BOOL ok) { answer(call, ok, ok ? Value() : Value(std::string("cannot open"))); }];
  } else if (name == "link.canOpen") {
    NSURL* url = [NSURL URLWithString:toNS(arg(a, 0))];
    answer(call, true, url && [UIApplication.sharedApplication canOpenURL:url]);
  } else if (name == "share") {
    NSMutableArray* items = [NSMutableArray array];
    if (toString(arg(a, 0)).size()) [items addObject:toNS(arg(a, 0))];
    if (toString(arg(a, 1)).size()) [items addObject:[NSURL URLWithString:toNS(arg(a, 1))] ?: toNS(arg(a, 1))];
    if (toString(arg(a, 2)).size()) [items addObject:[NSURL fileURLWithPath:toNS(arg(a, 2))]];
    UIActivityViewController* sheet = [[UIActivityViewController alloc] initWithActivityItems:items applicationActivities:nil];
    sheet.popoverPresentationController.sourceView = controller.view;
    sheet.popoverPresentationController.sourceRect = CGRectMake(controller.view.bounds.size.width / 2, controller.view.bounds.size.height, 1, 1);
    // completed: also when it was copied; an activity that was left again says nothing for sure
    sheet.completionWithItemsHandler = ^(UIActivityType type, BOOL completed, NSArray*, NSError* error) { answer(call, true, std::string(completed ? "shared" : type || error ? "unknown" : "dismissed")); };
    [controller presentViewController:sheet animated:YES completion:nil];
  } else if (name == "haptics") {
    const std::string& kind = toString(arg(a, 0));
    if (kind == "success" || kind == "warning" || kind == "error")
      [[UINotificationFeedbackGenerator new] notificationOccurred:kind == "success" ? UINotificationFeedbackTypeSuccess : kind == "warning" ? UINotificationFeedbackTypeWarning : UINotificationFeedbackTypeError];
    else if (kind == "selection") [[UISelectionFeedbackGenerator new] selectionChanged];
    else [[[UIImpactFeedbackGenerator alloc] initWithStyle:kind == "heavy" ? UIImpactFeedbackStyleHeavy : kind == "medium" ? UIImpactFeedbackStyleMedium : UIImpactFeedbackStyleLight] impactOccurred];
    answer(call, true, {});
  } else if (name == "keepAwake") {
    UIApplication.sharedApplication.idleTimerDisabled = toBool(arg(a, 0));
    answer(call, true, {});
  } else if (name == "statusBar") {
    if (onStatusBar) onStatusBar(toString(arg(a, 0)) == "light");
    answer(call, true, {});
  } else if (name == "orientation") {
    if (onOrientation) onOrientation(toNS(arg(a, 0)));
    answer(call, true, {});
  } else if (name == "permission") {
    answer(call, true, std::string("granted")); // photos: the picker and adding need none beforehand
  } else if (name == "pick.image" || name == "pick.file") {
    LNPicker* picker = [LNPicker new];
    picker_ = picker;
    picker.done = ^(NSArray<NSString*>* paths) { answer(call, true, fromNS([paths componentsJoinedByString:@"\n"])); };
    if (name == "pick.file") {
      UIDocumentPickerViewController* c = [[UIDocumentPickerViewController alloc] initForOpeningContentTypes:contentTypes(toString(arg(a, 0))) asCopy:YES];
      c.allowsMultipleSelection = toBool(arg(a, 1));
      c.delegate = picker;
      [controller presentViewController:c animated:YES completion:nil];
    } else if (toBool(arg(a, 0))) {
      if (![UIImagePickerController isSourceTypeAvailable:UIImagePickerControllerSourceTypeCamera]) return answer(call, false, std::string("no camera")), true;
      UIImagePickerController* c = [UIImagePickerController new];
      c.sourceType = UIImagePickerControllerSourceTypeCamera;
      c.delegate = picker;
      [controller presentViewController:c animated:YES completion:nil];
    } else {
      PHPickerConfiguration* config = [PHPickerConfiguration new];
      config.selectionLimit = toBool(arg(a, 1)) ? 0 : 1;
      config.selection = PHPickerConfigurationSelectionOrdered;
      config.filter = PHPickerFilter.imagesFilter;
      PHPickerViewController* c = [[PHPickerViewController alloc] initWithConfiguration:config];
      c.delegate = picker;
      [controller presentViewController:c animated:YES completion:nil];
    }
  } else if (name == "save.image") {
    NSURL* url = [NSURL fileURLWithPath:toNS(arg(a, 0))];
    [PHPhotoLibrary.sharedPhotoLibrary performChanges:^{ [PHAssetChangeRequest creationRequestForAssetFromImageAtFileURL:url]; } completionHandler:^(BOOL ok, NSError* error) {
      const std::string message = fromNS(error.localizedDescription ?: @"not saved");
      dispatch_async(dispatch_get_main_queue(), ^{ answer(call, ok, ok ? Value() : Value(message)); });
    }];
  } else if (name == "print") {
    UIPrintInteractionController* print = UIPrintInteractionController.sharedPrintController;
    print.printingItem = [NSURL fileURLWithPath:toNS(arg(a, 0))];
    [print presentAnimated:YES completionHandler:^(UIPrintInteractionController*, BOOL, NSError*) { answer(call, true, {}); }];
  } else {
    return false;
  }
  return true;
}

#if LUPINE_TESTING
Value IosHost::test(int node, const std::string& action, const Value& arg) {
  Entry& e = views_.at(node);
  auto text = [](NSString* s) -> Value { return std::string(s.UTF8String ?: ""); };
  if (action == "cpu") { // ms of CPU since the start: the whole app, its main thread (this one), 0 (no RenderThread here)
    struct rusage use;
    getrusage(RUSAGE_SELF, &use);
    const double total = (use.ru_utime.tv_sec + use.ru_stime.tv_sec) * 1000.0 + (use.ru_utime.tv_usec + use.ru_stime.tv_usec) / 1000.0;
    double main = 0;
    thread_basic_info_data_t info;
    mach_msg_type_number_t count = THREAD_BASIC_INFO_COUNT;
    mach_port_t thread = mach_thread_self();
    if (thread_info(thread, THREAD_BASIC_INFO, (thread_info_t)&info, &count) == KERN_SUCCESS)
      main = (info.user_time.seconds + info.system_time.seconds) * 1000.0 + (info.user_time.microseconds + info.system_time.microseconds) / 1000.0;
    mach_port_deallocate(mach_task_self(), thread);
    return std::to_string(total) + "," + std::to_string(main) + ",0";
  }
  if (action == "click") {
    if (e.type == "button") [(UIButton*)e.view sendActionsForControlEvents:UIControlEventTouchUpInside];
    else if ([e.view isKindOfClass:LNView.class] && ((LNView*)e.view).onPress) ((LNView*)e.view).onPress();
    else return false;
    return true;
  }
  if (action == "longPress") return ((LNTarget*)e.target).onLongPress ? (((LNTarget*)e.target).onLongPress(), Value(true)) : Value(false);
  if (action == "touch") return [e.view isKindOfClass:LNView.class] && ((LNView*)e.view).onTouch ? (((LNView*)e.view).onTouch(toNS(arg)), Value(true)) : Value(false);
  if (action == "tap") { // what a finger in the middle of the view would press
    for (UIView* v = [e.view.window hitTest:[e.view convertPoint:CGPointMake(CGRectGetMidX(e.view.bounds), CGRectGetMidY(e.view.bounds)) toView:nil] withEvent:nil]; v; v = v.superview)
      if ([v isKindOfClass:LNView.class] && ((LNView*)v).onPress) return ((LNView*)v).onPress(), Value(true);
    return false;
  }
  if (action == "tapText") { // "x,y"
    double x = 0, y = 0;
    std::sscanf(toString(arg).c_str(), "%lf,%lf", &x, &y);
    return (bool)[(LNView*)e.view pressSpanAt:CGPointMake(x, y)];
  }
  if (action == "toggle") {
    UISwitch* control = (UISwitch*)e.view;
    [control setOn:!control.on animated:NO];
    [control sendActionsForControlEvents:UIControlEventValueChanged];
    return true;
  }
  UIView<UITextInput>* input = e.field ? (UIView<UITextInput>*)e.field : e.area;
  if (action == "focus") return (bool)[e.view becomeFirstResponder];
  if (action == "focused") return (bool)e.view.isFirstResponder;
  if (action == "caret") {
    if (isNull(arg)) return (double)[input offsetFromPosition:input.beginningOfDocument toPosition:input.selectedTextRange.end];
    UITextPosition* p = [input positionFromPosition:input.beginningOfDocument offset:toInt(arg)];
    input.selectedTextRange = [input textRangeFromPosition:p toPosition:p];
    return true;
  }
  if (action == "type") {
    [input insertText:toNS(arg)];
    return true;
  }
  if (action == "text") return text(e.type == "button" ? [(UIButton*)e.view currentTitle] : e.field ? e.field.text : e.area ? e.area.text : e.label.text);
  if (action == "fits")
    return (bool)([e.label sizeThatFits:CGSizeMake(e.label.bounds.size.width, CGFLOAT_MAX)].height <= e.label.bounds.size.height + 1);
  if (action == "value" && e.type == "slider") return (double)((UISlider*)e.view).value;
  if (action == "value") return (bool)((UISwitch*)e.view).on;
  if (action == "enabled") return (bool)((UIControl*)e.view).enabled;
  if (action == "loaded") return e.type == "image" && ((LNPicture*)e.view).picture.image != nil;
  if (action == "x") return (double)e.view.frame.origin.x;
  if (action == "screenX") return (double)[e.view convertPoint:e.view.bounds.origin toView:nil].x;
  if (action == "screenY") return (double)[e.view convertPoint:e.view.bounds.origin toView:nil].y;
  if (action == "blur") return (bool)[e.view resignFirstResponder];
  if (action == "pixel") { // "x,y" in the view (before its transforms): what the screen shows there
    double x = 0, y = 0;
    std::sscanf(toString(arg).c_str(), "%lf,%lf", &x, &y);
    UIWindow* window = e.view.window;
    if (!window) return std::string("0,0,0,0");
    // one picture of the window for all the questions of this turn of the app
    static CGImageRef shot = nullptr;
    static CGFloat scale = 1;
    if (!shot) {
      UIGraphicsImageRendererFormat* format = [UIGraphicsImageRendererFormat preferredFormat];
      format.preferredRange = UIGraphicsImageRendererFormatRangeStandard;
      scale = format.scale;
      UIImage* image = [[[UIGraphicsImageRenderer alloc] initWithBounds:window.bounds format:format] imageWithActions:^(UIGraphicsImageRendererContext*) {
        [window drawViewHierarchyInRect:window.bounds afterScreenUpdates:NO];
      }];
      shot = CGImageRetain(image.CGImage);
      if (shot) dispatch_async(dispatch_get_main_queue(), ^{
        CGImageRelease(shot);
        shot = nullptr;
      });
    }
    if (!shot) return std::string("0,0,0,0");
    // where the view is laid out (with its translation), not where its other transforms take it
    const CGPoint at = CGPointMake(e.frame.x + e.translateX + x, e.frame.y + e.translateY + y);
    const CGPoint p = e.view.superview ? [e.view.superview convertPoint:at toView:nil] : CGPointMake(x, y);
    return pixelOf(shot, p.x * scale, p.y * scale);
  }
  if (action == "y") return (double)e.view.frame.origin.y;
  if (action == "width") return (double)e.view.frame.size.width;
  if (action == "height") return (double)e.view.frame.size.height;
  if (action == "exit") exit(toInt(arg));
  return {};
}
#endif

} // namespace lupine
