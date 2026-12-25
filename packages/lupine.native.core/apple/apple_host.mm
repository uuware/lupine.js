#import "apple_host.h"
#import <AVFoundation/AVFoundation.h>
#import <AudioToolbox/AudioToolbox.h>
#import <CoreText/CoreText.h>
#import <ImageIO/ImageIO.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#include <mutex>

#include <cstring>

// ---- modules

static NSMutableArray<Class>* moduleClasses() {
  static NSMutableArray* list = [NSMutableArray array];
  return list;
}
void LNRegisterModule(Class module) { [moduleClasses() addObject:module]; }
id LNArg(NSArray* args, NSUInteger i) { return i < args.count && args[i] != NSNull.null ? args[i] : nil; }
NSString* LNText(NSArray* args, NSUInteger i) {
  id o = LNArg(args, i);
  return [o isKindOfClass:NSString.class] ? o : @"";
}

@implementation LNModule
+ (NSString*)area { return @""; }
+ (NSArray<NSString*>*)viewTypes { return @[]; }
- (void)start {}
- (BOOL)call:(NSString*)name args:(NSArray*)args done:(void (^)(id, NSString*))done { return NO; }
- (id)callSync:(NSString*)name args:(NSArray*)args {
  throw std::runtime_error("no such function: " + std::string(name.UTF8String));
}
- (LNPlatformView<LNModuleView>*)viewOfType:(NSString*)type emit:(void (^)(NSString*, id))emit { return nil; }
- (BOOL)openURL:(NSURL*)url { return NO; }
- (BOOL)continueActivity:(NSUserActivity*)activity { return NO; }
@end

@interface LNHostBridge : NSObject <LNModuleHost>
@property(nonatomic) lupine::AppleHost* owner;
@end
@implementation LNHostBridge
- (void)emit:(NSString*)event payload:(id)payload {
  if (_owner->runtime()) _owner->runtime()->dispatchEvent(0, event.UTF8String, lupine::fromObject(payload));
}
- (LNPlatformController*)controller { return _owner->controllerForModules(); }
- (NSURL*)urlOf:(NSString*)src {
  if ([src hasPrefix:@"asset:/"]) return [NSURL fileURLWithPath:[NSBundle.mainBundle.resourcePath stringByAppendingPathComponent:[src substringFromIndex:7]]];
  return [src hasPrefix:@"/"] ? [NSURL fileURLWithPath:src] : [NSURL URLWithString:src];
}
@end

@implementation LNItemWatch {
  AVPlayerItem* _item;
  void (^_done)(CGSize, NSString*);
}
- (instancetype)initWithItem:(AVPlayerItem*)item done:(void (^)(CGSize, NSString*))done {
  if ((self = [super init])) {
    _item = item;
    _done = [done copy];
    [item addObserver:self forKeyPath:@"status" options:NSKeyValueObservingOptionInitial context:nil];
  }
  return self;
}
- (void)observeValueForKeyPath:(NSString*)path ofObject:(id)object change:(NSDictionary*)change context:(void*)context {
  const AVPlayerItemStatus status = _item.status;
  if (status == AVPlayerItemStatusUnknown) return;
  __weak LNItemWatch* me = self;
  dispatch_async(dispatch_get_main_queue(), ^{
    LNItemWatch* watch = me;
    if (!watch) return;
    AVPlayerItem* item = watch->_item;
    if (status == AVPlayerItemStatusFailed) watch->_done(CGSizeZero, item.error.localizedDescription ?: @"cannot play");
    else watch->_done(item.presentationSize, nil);
  });
}
- (void)dealloc { [_item removeObserver:self forKeyPath:@"status"]; }
@end

static double secondsOf(CMTime t) {
  const double s = CMTimeGetSeconds(t);
  return std::isfinite(s) && s > 0 ? s : 0;
}

@implementation LNPlayerWatch {
  __weak AVPlayer* _player;
  id _periodic;
  BOOL _observing, _waiting;
}
- (instancetype)initWithPlayer:(AVPlayer*)player {
  if ((self = [super init])) _player = player;
  return self;
}
- (void)setOnProgress:(void (^)(double, double))onProgress {
  _onProgress = [onProgress copy];
  AVPlayer* player = _player;
  if (_periodic || !player) return;
  __weak LNPlayerWatch* me = self;
  // also when the time jumps (a seek) and when it starts or stops
  _periodic = [player addPeriodicTimeObserverForInterval:CMTimeMakeWithSeconds(0.25, 600) queue:dispatch_get_main_queue() usingBlock:^(CMTime) { [me progressNow]; }];
}
- (void)progressNow {
  AVPlayer* player = _player;
  if (!player || !_onProgress) return;
  _onProgress(secondsOf(player.currentTime), secondsOf(player.currentItem.duration));
}
- (void)setOnBuffering:(void (^)(BOOL))onBuffering {
  _onBuffering = [onBuffering copy];
  AVPlayer* player = _player;
  if (_observing || !player) return;
  _observing = YES;
  [player addObserver:self forKeyPath:@"timeControlStatus" options:NSKeyValueObservingOptionInitial context:nil];
}
- (void)observeValueForKeyPath:(NSString*)path ofObject:(id)object change:(NSDictionary*)change context:(void*)context {
  __weak LNPlayerWatch* me = self;
  dispatch_async(dispatch_get_main_queue(), ^{
    LNPlayerWatch* watch = me;
    AVPlayer* player = watch ? watch->_player : nil;
    if (!player) return;
    const BOOL waiting = player.timeControlStatus == AVPlayerTimeControlStatusWaitingToPlayAtSpecifiedRate;
    if (waiting == watch->_waiting) return;
    watch->_waiting = waiting;
    if (watch->_onBuffering) watch->_onBuffering(waiting);
  });
}
- (void)stop {
  AVPlayer* player = _player;
  if (_periodic) [player removeTimeObserver:_periodic];
  if (_observing) [player removeObserver:self forKeyPath:@"timeControlStatus"];
  _periodic = nil;
  _observing = NO;
  _onProgress = nil;
  _onBuffering = nil;
}
- (void)dealloc { [self stop]; }
@end

// The requests of fetch: redirects aren't followed (src/polyfills.ts does it: other sites don't get the app's headers), the
// answer is limited, and goes into a file as it comes when one is given
@interface LNFetch : NSObject
@property(nonatomic) NSMutableData* data;
@property(nonatomic) NSFileHandle* file;
@property(nonatomic) NSString* path;
@property(nonatomic) double max;
@property(nonatomic) double received;
@property(nonatomic) NSString* problem;
@property(nonatomic, copy) void (^done)(NSData* data, NSHTTPURLResponse* response, NSString* error);
@end
@implementation LNFetch
@end

@interface LNFetches : NSObject <NSURLSessionDataDelegate>
@end
@implementation LNFetches {
  NSMutableDictionary<NSNumber*, LNFetch*>* _list; // only on the queue of the session
}
- (void)start:(NSURLSession*)session request:(NSURLRequest*)request fetch:(LNFetch*)fetch {
  NSURLSessionDataTask* task = [session dataTaskWithRequest:request];
  [session.delegateQueue addOperationWithBlock:^{
    if (!self->_list) self->_list = [NSMutableDictionary dictionary];
    self->_list[@(task.taskIdentifier)] = fetch;
    [task resume];
  }];
}
- (void)URLSession:(NSURLSession*)session task:(NSURLSessionTask*)task willPerformHTTPRedirection:(NSHTTPURLResponse*)response newRequest:(NSURLRequest*)request completionHandler:(void (^)(NSURLRequest*))next {
  next(nil);
}
- (void)URLSession:(NSURLSession*)session dataTask:(NSURLSessionDataTask*)task didReceiveResponse:(NSURLResponse*)response completionHandler:(void (^)(NSURLSessionResponseDisposition))next {
  LNFetch* f = _list[@(task.taskIdentifier)];
  const NSInteger status = [response isKindOfClass:NSHTTPURLResponse.class] ? ((NSHTTPURLResponse*)response).statusCode : 200;
  f.data = [NSMutableData data];
  if (f.path.length && status >= 200 && status < 300) {
    NSString* part = [f.path stringByAppendingString:@".part"];
    [NSFileManager.defaultManager createFileAtPath:part contents:nil attributes:nil];
    f.file = [NSFileHandle fileHandleForWritingAtPath:part];
    if (!f.file) f.problem = [@"can't write " stringByAppendingString:f.path];
  }
  next(f.problem ? NSURLSessionResponseCancel : NSURLSessionResponseAllow);
}
- (void)URLSession:(NSURLSession*)session dataTask:(NSURLSessionDataTask*)task didReceiveData:(NSData*)data {
  LNFetch* f = _list[@(task.taskIdentifier)];
  f.received += data.length;
  if (f.max > 0 && f.received > f.max) f.problem = [NSString stringWithFormat:@"the answer is larger than %.0f bytes", f.max];
  else if (f.file) {
    @try {
      [f.file writeData:data];
    } @catch (NSException* e) {
      f.problem = e.reason ?: @"can't write the file";
    }
  } else [f.data appendData:data];
  if (f.problem) [task cancel];
}
- (void)URLSession:(NSURLSession*)session task:(NSURLSessionTask*)task didCompleteWithError:(NSError*)error {
  LNFetch* f = _list[@(task.taskIdentifier)];
  [_list removeObjectForKey:@(task.taskIdentifier)];
  NSString* problem = f.problem ?: error.localizedDescription;
  if (f.file) {
    [f.file closeFile];
    NSString* part = [f.path stringByAppendingString:@".part"];
    if (!problem && rename(part.fileSystemRepresentation, f.path.fileSystemRepresentation) != 0) problem = [@"can't write " stringByAppendingString:f.path];
    if (problem) unlink(part.fileSystemRepresentation);
    f.data = [[[NSString stringWithFormat:@"%.0f", f.received] dataUsingEncoding:NSUTF8StringEncoding] mutableCopy];
  }
  f.done(f.data, (NSHTTPURLResponse*)task.response, problem);
}
@end

namespace lupine {

NSString* toNS(const Value& v) {
  const std::string& s = toString(v);
  return [[NSString alloc] initWithBytes:s.data() length:s.size() encoding:NSUTF8StringEncoding] ?: @"";
}
std::string fromNS(NSString* s) { return std::string(s.UTF8String ?: ""); }

LNColor* toColor(const Value& v) {
  uint32_t c;
  if (!parseColor(toString(v), c)) return nil;
  return [LNColor colorWithRed:((c >> 16) & 255) / 255.0 green:((c >> 8) & 255) / 255.0 blue:(c & 255) / 255.0 alpha:(c >> 24) / 255.0];
}

int parseWeight(const std::string& w) {
  if (w == "bold") return 700;
  const int n = std::atoi(w.c_str());
  return n ? n : 400;
}

LNFont* makeFont(const std::string& family, double size, int weight, bool italic) {
  const CGFloat w = weight >= 800 ? 0.56 : weight >= 700 ? 0.4 : weight >= 600 ? 0.3 : weight >= 500 ? 0.23 : weight < 400 ? -0.4 : 0;
  LNFont* font = ownFont(family, size);
  if (!font && family == "monospace") font = [LNFont monospacedSystemFontOfSize:size weight:w];
  else if (!font && family == "serif") font = [LNFont fontWithName:weight >= 600 ? @"TimesNewRomanPS-BoldMT" : @"TimesNewRomanPSMT" size:size];
  else if (!font && !family.empty() && family != "sans-serif" && family != "system-ui") font = [LNFont fontWithName:[NSString stringWithUTF8String:family.c_str()] size:size];
  if (!font) font = [LNFont systemFontOfSize:size weight:w];
  if (!italic) return font;
  CTFontRef slanted = CTFontCreateCopyWithSymbolicTraits((__bridge CTFontRef)font, 0, nullptr, kCTFontItalicTrait, kCTFontItalicTrait);
  return slanted ? (LNFont*)CFBridgingRelease(slanted) : font;
}

// "linear-gradient(135deg, #fff 0%, #000)"
bool parseGradient(const std::string& css, GradientSpec& out) {
  NSString* text = [NSString stringWithUTF8String:css.c_str()];
  NSRange open = [text rangeOfString:@"("];
  if (![text hasPrefix:@"linear-gradient"] || open.location == NSNotFound) return false;
  NSString* body = [text substringWithRange:NSMakeRange(open.location + 1, text.length - open.location - 2)];
  // commas outside of rgb(...)
  NSMutableArray<NSString*>* parts = [NSMutableArray array];
  int depth = 0;
  NSUInteger from = 0;
  for (NSUInteger i = 0; i <= body.length; i++) {
    const unichar c = i < body.length ? [body characterAtIndex:i] : ',';
    if (c == '(') depth++;
    else if (c == ')') depth--;
    else if (c == ',' && depth == 0) {
      [parts addObject:[[body substringWithRange:NSMakeRange(from, i - from)] stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet]];
      from = i + 1;
    }
  }
  if (!parts.count) return false;
  NSDictionary* sides = @{@"to top" : @0, @"to right" : @90, @"to bottom" : @180, @"to left" : @270, @"to bottom right" : @135, @"to top right" : @45, @"to bottom left" : @225, @"to top left" : @315};
  if ([parts[0] hasSuffix:@"deg"] || sides[parts[0]]) {
    out.angle = sides[parts[0]] ? [sides[parts[0]] doubleValue] : parts[0].doubleValue;
    [parts removeObjectAtIndex:0];
  }
  for (NSString* part in parts) {
    NSRange space = [part rangeOfString:@" " options:NSBackwardsSearch];
    NSString* name = part;
    double stop = -1;
    if (space.location != NSNotFound && [part hasSuffix:@"%"]) {
      stop = [part substringFromIndex:space.location + 1].doubleValue / 100;
      name = [part substringToIndex:space.location];
    }
    out.colors.push_back(toColor(fromNS(name)) ?: LNColor.clearColor);
    out.stops.push_back(stop);
  }
  for (size_t i = 0; i < out.stops.size(); i++)
    if (out.stops[i] < 0) out.stops[i] = out.stops.size() > 1 ? (double)i / (out.stops.size() - 1) : 0;
  return out.colors.size() > 1;
}

void paintGradient(CGContextRef c, const GradientSpec& g, CGRect box) {
  if (g.colors.size() < 2) return;
  std::vector<CGFloat> components, locations;
  CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
  for (size_t i = 0; i < g.colors.size(); i++) {
    CGColorRef color = CGColorCreateCopyByMatchingToColorSpace(space, kCGRenderingIntentDefault, g.colors[i].CGColor, nullptr);
    const CGFloat* k = color ? CGColorGetComponents(color) : nullptr;
    const size_t n = color ? CGColorGetNumberOfComponents(color) : 0;
    if (n == 4) components.insert(components.end(), {k[0], k[1], k[2], k[3]});
    else components.insert(components.end(), {0, 0, 0, 0});
    if (color) CGColorRelease(color);
    locations.push_back(g.stops[i]);
  }
  CGGradientRef gradient = CGGradientCreateWithColorComponents(space, components.data(), locations.data(), g.colors.size());
  // the line goes through the middle; as long as the corners are on it
  const double a = g.angle * M_PI / 180, dx = sin(a), dy = -cos(a);
  const double half = (fabs(box.size.width * dx) + fabs(box.size.height * dy)) / 2;
  const CGPoint mid = CGPointMake(CGRectGetMidX(box), CGRectGetMidY(box));
  // the context has its origin at the top: y grows downwards, as in CSS
  CGContextDrawLinearGradient(c, gradient, CGPointMake(mid.x - dx * half, mid.y - dy * half), CGPointMake(mid.x + dx * half, mid.y + dy * half),
      kCGGradientDrawsBeforeStartLocation | kCGGradientDrawsAfterEndLocation);
  CGGradientRelease(gradient);
  CGColorSpaceRelease(space);
}

std::string pixelOf(CGImageRef image, double x, double y) {
  const long w = image ? (long)CGImageGetWidth(image) : 0, h = image ? (long)CGImageGetHeight(image) : 0;
  const long px = (long)floor(x), py = (long)floor(y);
  if (px < 0 || py < 0 || px >= w || py >= h) return "0,0,0,0";
  uint8_t rgba[4] = {};
  CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
  CGContextRef c = CGBitmapContextCreate(rgba, 1, 1, 8, 4, space, (CGBitmapInfo)kCGImageAlphaPremultipliedLast | kCGBitmapByteOrder32Big);
  CGColorSpaceRelease(space);
  CGContextSetBlendMode(c, kCGBlendModeCopy);
  CGContextSetInterpolationQuality(c, kCGInterpolationNone);
  // the pixel lands on the only one of the context (whose origin is at the bottom)
  CGContextDrawImage(c, CGRectMake(-px, py + 1 - h, w, h), image);
  CGContextRelease(c);
  const int a = rgba[3];
  if (a > 0 && a < 255)
    for (int k = 0; k < 3; k++) rgba[k] = (uint8_t)std::min(255, (rgba[k] * 255 + a / 2) / a);
  char text[32];
  std::snprintf(text, sizeof text, "%d,%d,%d,%d", rgba[0], rgba[1], rgba[2], a);
  return text;
}

std::string videoLoaded(CGSize size, AVPlayerItem* item) {
  char text[96];
  std::snprintf(text, sizeof text, "%.2f,%.2f,%.3f", size.width, size.height, item ? secondsOf(item.duration) : 0.0);
  return text;
}

NSArray* contentTypes(const std::string& mimeTypes) {
  NSMutableArray* list = [NSMutableArray array];
  for (NSString* part in [[NSString stringWithUTF8String:mimeTypes.c_str()] componentsSeparatedByString:@","]) {
    NSString* type = [part stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
    UTType* t = [type isEqualToString:@"audio/*"] ? UTTypeAudio : [type isEqualToString:@"image/*"] ? UTTypeImage : [type isEqualToString:@"video/*"] ? UTTypeMovie : [type isEqualToString:@"text/*"] ? UTTypeText
                                                                                                 : [type hasPrefix:@"."] ? [UTType typeWithFilenameExtension:[type substringFromIndex:1]] : [UTType typeWithMIMEType:type];
    if (t) [list addObject:t];
  }
  return list.count ? list : @[ UTTypeItem ];
}

bool parseShadow(const std::string& css, ShadowSpec& out) {
  double v[3] = {0, 0, 0};
  const char* p = css.c_str();
  int n = 0;
  while (n < 4) {
    char* end;
    const double d = std::strtod(p, &end);
    if (end == p) break;
    if (n < 3) v[n] = d;
    n++;
    p = end;
    while (*p == 'p' || *p == 'x' || *p == ' ') p++;
  }
  if (n < 2) return false;
  out.x = v[0];
  out.y = v[1];
  out.blur = v[2];
  out.color = toColor(std::string(p)) ?: [LNColor colorWithRed:0 green:0 blue:0 alpha:0.3];
  return true;
}

NSAttributedString* parseSpans(const std::string& spans, LNFont* font, LNColor* color, const std::string& family, double size, int weight, bool italic) {
  NSMutableAttributedString* result = [NSMutableAttributedString new];
  NSString* all = [NSString stringWithUTF8String:spans.c_str()] ?: @"";
  for (NSString* span in [all componentsSeparatedByString:@"\x1e"]) {
    NSArray<NSString*>* f = [span componentsSeparatedByString:@"\x1f"];
    if (f.count < 6) continue;
    NSMutableDictionary* a = [NSMutableDictionary dictionary];
    const double s = f[2].length ? f[2].doubleValue : size;
    const int w = f[3].length ? parseWeight(fromNS(f[3])) : weight;
    const bool slanted = f.count > 7 && f[7].length ? [f[7] isEqualToString:@"italic"] : italic;
    const std::string own = f.count > 8 && f[8].length ? fromNS(f[8]) : family;
    a[NSFontAttributeName] = f[2].length || f[3].length || slanted != italic || own != family ? makeFont(own, s, w, slanted) : font;
    LNColor* c = f[1].length ? toColor(fromNS(f[1])) : color;
    if (c) a[NSForegroundColorAttributeName] = c;
    if ([f[4] isEqualToString:@"underline"]) a[NSUnderlineStyleAttributeName] = @(NSUnderlineStyleSingle);
    if ([f[4] isEqualToString:@"line-through"]) a[NSStrikethroughStyleAttributeName] = @(NSUnderlineStyleSingle);
    if (f[5].length) a[NSBackgroundColorAttributeName] = toColor(fromNS(f[5]));
    if (f.count > 6 && f[6].length) a[kSpanAttribute] = @(f[6].intValue);
    [result appendAttributedString:[[NSAttributedString alloc] initWithString:f[0] attributes:a]];
  }
  return result;
}

bool TextLook::set(const std::string& name, const Value& v) {
  if (name == "text") {
    text = toString(v);
    spans.clear();
  } else if (name == "spans") spans = toString(v);
  else if (name == "color") color = toColor(v);
  else if (name == "fontSize") size = toNumber(v, 14);
  else if (name == "fontWeight") weight = parseWeight(toString(v));
  else if (name == "fontFamily") family = toString(v);
  else if (name == "fontStyle") italic = toString(v) == "italic";
  else if (name == "lineHeight") lineHeight = toNumber(v);
  else if (name == "letterSpacing") letterSpacing = toNumber(v);
  else if (name == "textDecorationLine") decoration = toString(v);
  else if (name == "textAlign") align = toString(v);
  else if (name == "numberOfLines") lines = toInt(v);
  else return false;
  return true;
}

NSAttributedString* TextLook::attributed() const {
#if TARGET_OS_OSX
  LNColor* normal = NSColor.labelColor;
#else
  LNColor* normal = UIColor.labelColor;
#endif
  NSMutableAttributedString* s = spans.empty()
      ? [[NSMutableAttributedString alloc] initWithString:toNS(text) attributes:@{NSFontAttributeName : font(), NSForegroundColorAttributeName : color ?: normal}]
      : [parseSpans(spans, font(), color ?: normal, family, size, weight, italic) mutableCopy];
  const NSRange all = NSMakeRange(0, s.length);
  NSMutableParagraphStyle* paragraph = [NSMutableParagraphStyle new];
  paragraph.alignment = align == "center" ? NSTextAlignmentCenter : align == "right" ? NSTextAlignmentRight : align == "left" ? NSTextAlignmentLeft : NSTextAlignmentNatural;
  if (lines) paragraph.lineBreakMode = NSLineBreakByTruncatingTail;
#if TARGET_OS_OSX
  // a label of several lines wraps first
  if (lines > 1) paragraph.lineBreakMode = NSLineBreakByWordWrapping;
#endif
  if (lineHeight > 0) {
    paragraph.minimumLineHeight = paragraph.maximumLineHeight = lineHeight;
    LNFont* f = font();
    // centre the text in its line
    [s addAttribute:NSBaselineOffsetAttributeName value:@((lineHeight - (f.ascender - f.descender)) / 2) range:all];
    // the system would paint it where the text was before
    [s enumerateAttribute:NSBackgroundColorAttributeName inRange:all options:0 usingBlock:^(id background, NSRange range, BOOL*) {
      if (!background) return;
      [s addAttribute:kBackAttribute value:background range:range];
      [s removeAttribute:NSBackgroundColorAttributeName range:range];
    }];
  }
  [s addAttribute:NSParagraphStyleAttributeName value:paragraph range:all];
  if (letterSpacing != 0) [s addAttribute:NSKernAttributeName value:@(letterSpacing) range:all];
  if (decoration == "underline") [s addAttribute:NSUnderlineStyleAttributeName value:@(NSUnderlineStyleSingle) range:all];
  if (decoration == "line-through") [s addAttribute:NSStrikethroughStyleAttributeName value:@(NSUnderlineStyleSingle) range:all];
  return s;
}

// ---- images by number, for the canvas

namespace {
std::unordered_map<int, CGImageRef> images;
int nextImage = 1;
std::mutex imagesMutex; // canvas.pixels paints on another thread

CGImageRef imageOf(int id) CF_RETURNS_RETAINED {
  std::lock_guard<std::mutex> lock(imagesMutex);
  auto it = images.find(id);
  return it == images.end() ? nullptr : CGImageRetain(it->second);
}

int addImage(CGImageRef CF_CONSUMED image) {
  std::lock_guard<std::mutex> lock(imagesMutex);
  images[nextImage] = image;
  return nextImage++;
}

CGImageRef decodeImage(NSData* data) CF_RETURNS_RETAINED {
  if (!data.length) return nullptr;
  CGImageSourceRef source = CGImageSourceCreateWithData((__bridge CFDataRef)data, nullptr);
  if (!source) return nullptr;
  // honours the orientation in the file
  NSDictionary* options = @{(id)kCGImageSourceCreateThumbnailFromImageAlways : @YES, (id)kCGImageSourceCreateThumbnailWithTransform : @YES, (id)kCGImageSourceShouldCacheImmediately : @YES, (id)kCGImageSourceThumbnailMaxPixelSize : @4096};
  CGImageRef image = CGImageSourceCreateThumbnailAtIndex(source, 0, (__bridge CFDictionaryRef)options);
  CFRelease(source);
  return image;
}

NSData* dataOf(NSString* src) {
  if ([src hasPrefix:@"data:"]) {
    NSRange comma = [src rangeOfString:@","];
    if (comma.location == NSNotFound) return nil;
    return [[NSData alloc] initWithBase64EncodedString:[src substringFromIndex:comma.location + 1] options:NSDataBase64DecodingIgnoreUnknownCharacters];
  }
  if ([src hasPrefix:@"asset:/"]) return [NSData dataWithContentsOfFile:[NSBundle.mainBundle.resourcePath stringByAppendingPathComponent:[src substringFromIndex:7]]];
  if ([src hasPrefix:@"file://"]) return [NSData dataWithContentsOfURL:[NSURL URLWithString:src]];
  return [NSData dataWithContentsOfFile:src];
}

} // namespace

// ---- canvas

Drawing Drawing::make(const Bytes& bytes, const std::string& texts) {
  Drawing d;
  if (bytes) {
    d.data.resize(bytes->size() / sizeof(float));
    std::memcpy(d.data.data(), bytes->data(), d.data.size() * sizeof(float));
  }
  for (size_t i = 0; i < d.data.size() && !d.layer;) {
    const float* p = &d.data[i];
    switch ((int)p[0]) {
      case 1: case 2: i += 1; break;
      case 3: i += 7; break;
      case 4: i += 3 + (size_t)p[2]; break;
      case 10: i += 5 + (size_t)p[4]; break;
      case 11: i += 9 + (size_t)p[7] + (size_t)p[8 + (size_t)p[7]]; break;
      case 12: i += 11 + (size_t)p[8] * 3 + (size_t)p[10 + (size_t)p[8] * 3]; break;
      case 13: {
        // the gradient as in 12, then the line as in 11
        const size_t at = 9 + (size_t)p[8] * 3, dashes = (size_t)p[at + 4];
        i += at + 6 + dashes + (size_t)p[at + 5 + dashes];
        break;
      }
      case 20: case 21: i += 13; break;
      case 30: i += 12; break;
      case 41: i += 6; break;
      default: d.layer = true; // blend, clear
    }
  }
  d.texts = [([NSString stringWithUTF8String:texts.c_str()] ?: @"") componentsSeparatedByString:@"\x1f"];
  return d;
}

static void paintCommands(CGContextRef c, const Drawing& drawing);

void paint(CGContextRef c, const Drawing& drawing) {
  if (drawing.layer) CGContextBeginTransparencyLayer(c, nullptr);
  paintCommands(c, drawing);
  if (drawing.layer) CGContextEndTransparencyLayer(c);
}

static void paintCommands(CGContextRef c, const Drawing& drawing) {
  const float* p = drawing.data.data();
  const float* end = p + drawing.data.size();
  auto setPath = [&](size_t n) {
    const float* stop = p + n;
    CGContextBeginPath(c);
    while (p < stop) {
      switch ((int)*p++) {
        case 0: CGContextMoveToPoint(c, p[0], p[1]); p += 2; break;
        case 1: CGContextAddLineToPoint(c, p[0], p[1]); p += 2; break;
        case 2: CGContextAddCurveToPoint(c, p[0], p[1], p[2], p[3], p[4], p[5]); p += 6; break;
        default: CGContextClosePath(c);
      }
    }
  };
  auto setColor = [&](bool fill, float rgb, float alpha) {
    const uint32_t v = (uint32_t)rgb;
    const CGFloat r = ((v >> 16) & 255) / 255.0, g = ((v >> 8) & 255) / 255.0, b = (v & 255) / 255.0;
    if (fill) CGContextSetRGBFillColor(c, r, g, b, alpha);
    else CGContextSetRGBStrokeColor(c, r, g, b, alpha);
  };
  while (p < end) {
    const int code = (int)*p++;
    switch (code) {
      case 1: CGContextSaveGState(c); break;
      case 2: CGContextRestoreGState(c); break;
      case 3: CGContextConcatCTM(c, CGAffineTransformMake(p[0], p[1], p[2], p[3], p[4], p[5])); p += 6; break;
      case 4: {
        const bool evenOdd = p[0] != 0;
        const size_t n = (size_t)p[1];
        p += 2;
        setPath(n);
        if (evenOdd) CGContextEOClip(c);
        else CGContextClip(c);
        break;
      }
      case 10: {
        setColor(true, p[0], p[1]);
        const bool evenOdd = p[2] != 0;
        const size_t n = (size_t)p[3];
        p += 4;
        setPath(n);
        if (evenOdd) CGContextEOFillPath(c);
        else CGContextFillPath(c);
        break;
      }
      case 11: {
        setColor(false, p[0], p[1]);
        CGContextSetLineWidth(c, p[2]);
        CGContextSetLineCap(c, p[3] == 1 ? kCGLineCapRound : p[3] == 2 ? kCGLineCapSquare : kCGLineCapButt);
        CGContextSetLineJoin(c, p[4] == 1 ? kCGLineJoinRound : p[4] == 2 ? kCGLineJoinBevel : kCGLineJoinMiter);
        CGContextSetMiterLimit(c, p[5]);
        const size_t dashes = (size_t)p[6];
        std::vector<CGFloat> dash(p + 7, p + 7 + dashes);
        CGContextSetLineDash(c, 0, dash.data(), dashes);
        const size_t n = (size_t)p[7 + dashes];
        p += 8 + dashes;
        setPath(n);
        CGContextStrokePath(c);
        break;
      }
      case 12:
      case 13: {
        // a gradient over a path (12), or over the outline of its line (13)
        const bool radial = p[0] != 0;
        const CGPoint a = CGPointMake(p[1], p[2]), b = CGPointMake(p[3], p[4]);
        const float r0 = p[5], r1 = p[6];
        const size_t stops = (size_t)p[7];
        p += 8;
        std::vector<CGFloat> components, locations;
        for (size_t i = 0; i < stops; i++, p += 3) {
          const uint32_t v = (uint32_t)p[1];
          locations.push_back(p[0]);
          components.insert(components.end(), {((v >> 16) & 255) / 255.0, ((v >> 8) & 255) / 255.0, (v & 255) / 255.0, (CGFloat)p[2]});
        }
        CGContextSaveGState(c);
        bool evenOdd = false;
        float width = 1;
        size_t n;
        if (code == 12) {
          evenOdd = p[0] != 0;
          n = (size_t)p[1];
          p += 2;
        } else {
          width = p[0];
          CGContextSetLineWidth(c, p[0]);
          CGContextSetLineCap(c, p[1] == 1 ? kCGLineCapRound : p[1] == 2 ? kCGLineCapSquare : kCGLineCapButt);
          CGContextSetLineJoin(c, p[2] == 1 ? kCGLineJoinRound : p[2] == 2 ? kCGLineJoinBevel : kCGLineJoinMiter);
          CGContextSetMiterLimit(c, p[3]);
          const size_t dashes = (size_t)p[4];
          std::vector<CGFloat> dash(p + 5, p + 5 + dashes);
          CGContextSetLineDash(c, 0, dash.data(), dashes);
          n = (size_t)p[5 + dashes];
          p += 6 + dashes;
        }
        setPath(n);
        if (code == 13) CGContextReplacePathWithStrokedPath(c);
        if (evenOdd) CGContextEOClip(c);
        else CGContextClip(c);
        if (stops && width > 0) {
          CGColorSpaceRef space = CGColorSpaceCreateDeviceRGB();
          CGGradientRef gradient = CGGradientCreateWithColorComponents(space, components.data(), locations.data(), stops);
          const CGGradientDrawingOptions both = kCGGradientDrawsBeforeStartLocation | kCGGradientDrawsAfterEndLocation;
          if (radial) CGContextDrawRadialGradient(c, gradient, a, r0, b, r1, both);
          else CGContextDrawLinearGradient(c, gradient, a, b, both);
          CGGradientRelease(gradient);
          CGColorSpaceRelease(space);
        }
        CGContextRestoreGState(c);
        break;
      }
      case 20:
      case 21: {
        NSString* text = drawing.texts[MIN((NSUInteger)p[10], drawing.texts.count - 1)];
        NSString* family = drawing.texts[MIN((NSUInteger)p[11], drawing.texts.count - 1)];
        LNFont* font = makeFont(fromNS(family), p[5], (int)p[6], p[7] != 0);
        setColor(code == 20, p[0], p[1]);
        setColor(code != 20, p[0], p[1]);
        NSDictionary* attributes = @{(id)kCTFontAttributeName : font, (id)kCTForegroundColorFromContextAttributeName : @YES};
        NSAttributedString* string = [[NSAttributedString alloc] initWithString:text attributes:attributes];
        CTLineRef line = CTLineCreateWithAttributedString((__bridge CFAttributedStringRef)string);
        CGFloat ascent, descent, leading;
        const double width = CTLineGetTypographicBounds(line, &ascent, &descent, &leading);
        const double x = p[3] - (p[8] == 1 ? width / 2 : p[8] == 2 ? width : 0);
        const double y = p[4] + (p[9] == 1 ? ascent : p[9] == 2 ? (ascent - descent) / 2 : p[9] == 3 ? -descent : 0);
        CGContextSaveGState(c);
        CGContextTranslateCTM(c, x, y);
        CGContextScaleCTM(c, 1, -1);
        CGContextSetTextMatrix(c, CGAffineTransformIdentity);
        CGContextSetTextPosition(c, 0, 0);
        if (code == 21) {
          CGContextSetLineWidth(c, p[2]);
          CGContextSetLineDash(c, 0, nullptr, 0);
          CGContextSetTextDrawingMode(c, kCGTextStroke);
        }
        CTLineDraw(line, c);
        CGContextRestoreGState(c);
        CFRelease(line);
        p += 12;
        break;
      }
      case 30: {
        if (CGImageRef image = imageOf((int)p[0])) {
          const CGRect source = CGRectMake(p[1], p[2], p[3], p[4]);
          CGImageRef part = source.origin.x == 0 && source.origin.y == 0 && source.size.width == CGImageGetWidth(image) && source.size.height == CGImageGetHeight(image)
                                ? CGImageRetain(image) : CGImageCreateWithImageInRect(image, source);
          if (part) {
            CGContextSaveGState(c);
            CGContextSetAlpha(c, p[9]);
            CGContextSetInterpolationQuality(c, p[10] != 0 ? kCGInterpolationDefault : kCGInterpolationNone);
            CGContextTranslateCTM(c, p[5], p[6] + p[8]);
            CGContextScaleCTM(c, 1, -1);
            CGContextDrawImage(c, CGRectMake(0, 0, p[7], p[8]), part);
            CGContextRestoreGState(c);
            CGImageRelease(part);
          }
          CGImageRelease(image);
        }
        p += 11;
        break;
      }
      case 41: {
        if (p[0] > 0 || p[1] != 0 || p[2] != 0) {
          const uint32_t v = (uint32_t)p[3];
          CGColorRef color = [LNColor colorWithRed:((v >> 16) & 255) / 255.0 green:((v >> 8) & 255) / 255.0 blue:(v & 255) / 255.0 alpha:p[4]].CGColor;
          CGContextSetShadowWithColor(c, CGSizeMake(p[1], p[2]), p[0], color);
        } else {
          CGContextSetShadowWithColor(c, CGSizeZero, 0, nullptr);
        }
        p += 5;
        break;
      }
      case 42: {
        static const CGBlendMode modes[] = {kCGBlendModeNormal, kCGBlendModeDestinationOut, kCGBlendModePlusLighter, kCGBlendModeMultiply, kCGBlendModeScreen, kCGBlendModeDestinationOver, kCGBlendModeSourceIn, kCGBlendModeSourceAtop, kCGBlendModeXOR, kCGBlendModeCopy};
        CGContextSetBlendMode(c, modes[(int)p[0] % 10]);
        p += 1;
        break;
      }
      case 50: CGContextClearRect(c, CGRectMake(p[0], p[1], p[2], p[3])); p += 4; break;
      default: return; // not ours
    }
  }
}

// ---- host

id toObject(const Value& v) {
  if (auto* b = std::get_if<bool>(&v)) return @(*b);
  if (auto* n = std::get_if<double>(&v)) return @(*n);
  if (std::holds_alternative<std::string>(v)) return toNS(v);
  if (auto* bytes = std::get_if<Bytes>(&v); bytes && *bytes) return [NSData dataWithBytes:(*bytes)->data() length:(*bytes)->size()];
  return nil;
}

Value fromObject(id o) {
  if ([o isKindOfClass:NSString.class]) return fromNS(o);
  if ([o isKindOfClass:NSNumber.class]) return CFGetTypeID((__bridge CFTypeRef)o) == CFBooleanGetTypeID() ? Value((bool)[o boolValue]) : Value([o doubleValue]);
  if ([o isKindOfClass:NSData.class]) return makeBytes(std::vector<uint8_t>((const uint8_t*)[o bytes], (const uint8_t*)[o bytes] + [o length]));
  return {};
}

// the canvas of canvas.png and canvas.pixels: commands, texts, width, height, scale
static CGContextRef paintCanvas(const Args& a) CF_RETURNS_RETAINED {
  const double scale = toNumber(arg(a, 4), 1);
  const size_t w = (size_t)std::max(1.0, std::round(toNumber(arg(a, 2)) * scale)), h = (size_t)std::max(1.0, std::round(toNumber(arg(a, 3)) * scale));
  auto* bytes = std::get_if<Bytes>(&arg(a, 0));
  Drawing drawing = Drawing::make(bytes ? *bytes : nullptr, toString(arg(a, 1)));
  CGColorSpaceRef space = CGColorSpaceCreateDeviceRGB();
  CGContextRef context = CGBitmapContextCreate(nullptr, w, h, 8, w * 4, space, (CGBitmapInfo)kCGImageAlphaPremultipliedLast);
  CGColorSpaceRelease(space);
  CGContextTranslateCTM(context, 0, h);
  CGContextScaleCTM(context, scale, -scale);
  paint(context, drawing);
  return context;
}

// RGBA, not premultiplied
static Value pixelsOf(CGContextRef context) {
  auto* from = (const uint8_t*)CGBitmapContextGetData(context);
  std::vector<uint8_t> out(from, from + CGBitmapContextGetWidth(context) * CGBitmapContextGetHeight(context) * 4);
  for (size_t i = 0; i < out.size(); i += 4)
    if (const int alpha = out[i + 3]; alpha && alpha < 255)
      for (int k = 0; k < 3; k++) out[i + k] = (uint8_t)std::min(255, (out[i + k] * 255 + alpha / 2) / alpha);
  return makeBytes(std::move(out));
}

static NSArray* toObjects(const Args& args) {
  NSMutableArray* list = [NSMutableArray array];
  for (auto& a : args) [list addObject:toObject(a) ?: NSNull.null];
  return list;
}

AppleHost::AppleHost() {
  LNHostBridge* bridge = [LNHostBridge new];
  bridge.owner = this;
  bridge_ = bridge;
  modules_ = [NSMutableDictionary dictionary];
  for (Class c in moduleClasses()) {
    LNModule* m = [c new];
    m.host = bridge;
    modules_[[c area]] = m;
  }
}

void AppleHost::startModules() {
  for (LNModule* m in modules_.allValues) [m start];
}

bool AppleHost::openUrl(NSURL* url) {
  for (LNModule* m in modules_.allValues)
    if ([m openURL:url]) return true;
  return false;
}

bool AppleHost::continueActivity(NSUserActivity* activity) {
  for (LNModule* m in modules_.allValues)
    if ([m continueActivity:activity]) return true;
  return false;
}

LNPlatformView<LNModuleView>* AppleHost::moduleView(int node, const std::string& type) {
  for (LNModule* m in modules_.allValues)
    if ([[m.class viewTypes] containsObject:toNS(type)])
      return [m viewOfType:toNS(type) emit:^(NSString* event, id payload) { emit(node, event.UTF8String, fromObject(payload)); }];
  return nil;
}

void AppleHost::post(std::function<void()> task) {
  dispatch_async(dispatch_get_main_queue(), ^{ task(); });
}

std::string AppleHost::directory(const std::string& kind) {
  const NSSearchPathDirectory where = kind == "cache" ? NSCachesDirectory : TARGET_OS_OSX ? NSApplicationSupportDirectory : NSDocumentDirectory;
  NSString* path = NSSearchPathForDirectoriesInDomains(where, NSUserDomainMask, YES).firstObject;
  // on macOS these folders belong to all apps
  if (TARGET_OS_OSX) path = [path stringByAppendingPathComponent:NSBundle.mainBundle.bundleIdentifier ?: @"lupine"];
  [NSFileManager.defaultManager createDirectoryAtPath:path withIntermediateDirectories:YES attributes:nil error:nil];
  return fromNS(path);
}

bool AppleHost::decodeSound(const std::string& file, Sound& sound) {
  ExtAudioFileRef in = nullptr;
  if (ExtAudioFileOpenURL((__bridge CFURLRef)[NSURL fileURLWithPath:[NSString stringWithUTF8String:file.c_str()]], &in)) return false;
  AudioStreamBasicDescription format = {};
  UInt32 size = sizeof format;
  ExtAudioFileGetProperty(in, kExtAudioFileProperty_FileDataFormat, &size, &format);
  sound.rate = (int)format.mSampleRate;
  sound.channels = MIN(2, (int)format.mChannelsPerFrame);
  AudioStreamBasicDescription out = {format.mSampleRate, kAudioFormatLinearPCM, kAudioFormatFlagIsFloat | kAudioFormatFlagIsPacked, (UInt32)sound.channels * 4, 1, (UInt32)sound.channels * 4, (UInt32)sound.channels, 32, 0};
  bool ok = sound.channels > 0 && !ExtAudioFileSetProperty(in, kExtAudioFileProperty_ClientDataFormat, sizeof out, &out);
  std::vector<float> block(8192 * 2);
  while (ok) {
    UInt32 frames = 8192;
    AudioBufferList list = {1, {{(UInt32)sound.channels, (UInt32)(frames * sound.channels * 4), block.data()}}};
    if (ExtAudioFileRead(in, &frames, &list)) ok = false;
    if (!ok || !frames) break;
    sound.samples.insert(sound.samples.end(), block.begin(), block.begin() + frames * sound.channels);
  }
  ExtAudioFileDispose(in);
  return ok;
}

std::shared_ptr<const uint8_t> AppleHost::mapAsset(const std::string& name, size_t& size) {
  NSString* path = [NSBundle.mainBundle.resourcePath stringByAppendingPathComponent:[NSString stringWithUTF8String:name.c_str()]];
  NSData* data = [NSData dataWithContentsOfFile:path options:NSDataReadingMappedIfSafe error:nil];
  if (!data) return nullptr;
  size = data.length;
  return {static_cast<const uint8_t*>(data.bytes), [data](const uint8_t*) {}};
}

bool AppleHost::readAsset(const std::string& name, std::vector<uint8_t>& data) {
  NSData* d = [NSData dataWithContentsOfFile:[NSBundle.mainBundle.resourcePath stringByAppendingPathComponent:[NSString stringWithUTF8String:name.c_str()]]];
  if (!d) return false;
  data.assign((const uint8_t*)d.bytes, (const uint8_t*)d.bytes + d.length);
  return true;
}

void AppleHost::setTimer(int timer, double ms) {
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(ms * NSEC_PER_MSEC)), dispatch_get_main_queue(), ^{
    if (runtime_) runtime_->fireTimer(timer);
  });
}

std::string AppleHost::language() { return fromNS(NSLocale.preferredLanguages.firstObject ?: @"en"); }

Value AppleHost::getItem(const std::string& key) {
  NSString* value = [NSUserDefaults.standardUserDefaults stringForKey:[@"lupine." stringByAppendingString:toNS(key)]];
  return value ? Value(fromNS(value)) : Value();
}

void AppleHost::setItem(const std::string& key, const Value& value) {
  [NSUserDefaults.standardUserDefaults setObject:isNull(value) ? nil : toNS(value) forKey:[@"lupine." stringByAppendingString:toNS(key)]];
}

void AppleHost::log(int level, const std::string& message) {
  fprintf(stderr, "[lupine] %s\n", message.c_str());
}

Value AppleHost::callSync(const std::string& name, const Args& a) {
  // the splash screen (iOS: the cover of the launch screen, main.mm) stays until done
  if (name == "splash.keep" || name == "splash.done") {
    NSString* what = name == "splash.keep" ? @"keep" : @"done";
    dispatch_async(dispatch_get_main_queue(), ^{
      [NSNotificationCenter.defaultCenter postNotificationName:@"LupineSplash" object:what];
    });
    return {};
  }
  if (name == "text.measure") {
    NSDictionary* attributes = @{NSFontAttributeName : makeFont(toString(arg(a, 4)), toNumber(arg(a, 1), 10), (int)toNumber(arg(a, 2), 400), toBool(arg(a, 3)))};
    NSAttributedString* string = [[NSAttributedString alloc] initWithString:toNS(arg(a, 0)) attributes:attributes];
    CTLineRef line = CTLineCreateWithAttributedString((__bridge CFAttributedStringRef)string);
    const double width = CTLineGetTypographicBounds(line, nullptr, nullptr, nullptr);
    CFRelease(line);
    return width;
  }
  if (name == "view.window") {
    const CGPoint p = positionInWindow(toInt(arg(a, 0)));
    return std::to_string(p.x) + "," + std::to_string(p.y);
  }
  if (name == "canvas.pixels") {
    CGContextRef context = paintCanvas(a);
    Value pixels = pixelsOf(context);
    CGContextRelease(context);
    return pixels;
  }
  if (name == "image.pixels") {
    CGImageRef image = imageOf(toInt(arg(a, 0)));
    if (!image) throw std::runtime_error("no such image");
    const size_t w = CGImageGetWidth(image), h = CGImageGetHeight(image);
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGContextRef context = CGBitmapContextCreate(nullptr, w, h, 8, w * 4, space, (CGBitmapInfo)kCGImageAlphaPremultipliedLast);
    CGColorSpaceRelease(space);
    CGContextDrawImage(context, CGRectMake(0, 0, w, h), image);
    CGImageRelease(image);
    Value pixels = pixelsOf(context);
    CGContextRelease(context);
    return pixels;
  }
  if (name == "image.create") {
    const auto& bytes = toBytes(arg(a, 0));
    const size_t w = (size_t)toNumber(arg(a, 1)), h = (size_t)toNumber(arg(a, 2));
    if (!w || !h || bytes.size() < w * h * 4) throw std::runtime_error("image.create: not enough pixels");
    CGDataProviderRef provider = CGDataProviderCreateWithCFData((__bridge CFDataRef)[NSData dataWithBytes:bytes.data() length:w * h * 4]);
    CGColorSpaceRef space = CGColorSpaceCreateDeviceRGB();
    const int id = addImage(CGImageCreate(w, h, 8, 32, w * 4, space, (CGBitmapInfo)(toBool(arg(a, 3)) ? kCGImageAlphaNoneSkipLast : kCGImageAlphaLast), provider, nullptr, true, kCGRenderingIntentDefault));
    CGColorSpaceRelease(space);
    CGDataProviderRelease(provider);
    return (double)id;
  }
  if (name == "image.free") {
    std::lock_guard<std::mutex> lock(imagesMutex);
    auto it = images.find(toInt(arg(a, 0)));
    if (it != images.end()) {
      CGImageRelease(it->second);
      images.erase(it);
    }
    return {};
  }
  if (name == "launchArgs") {
    NSArray* list = NSProcessInfo.processInfo.arguments;
    return fromNS([[list subarrayWithRange:NSMakeRange(1, list.count - 1)] componentsJoinedByString:@"\n"]);
  }
  const size_t dot = name.find('.');
  if (LNModule* m = dot == std::string::npos ? nil : modules_[toNS(name.substr(0, dot))]) return fromObject([m callSync:toNS(name.substr(dot + 1)) args:toObjects(a)]);
  throw std::runtime_error("no such function: " + name);
}

NSDictionary<NSString*, NSString*>* AppleHost::parseHeaders(NSString* lines) {
  NSMutableDictionary* all = [NSMutableDictionary dictionary];
  for (NSString* line in [lines componentsSeparatedByString:@"\n"]) {
    NSRange colon = [line rangeOfString:@": "];
    if (colon.location != NSNotFound) all[[line substringToIndex:colon.location]] = [line substringFromIndex:colon.location + 2];
  }
  return all;
}

void AppleHost::loadImage(NSString* src, NSString* headers, void (^done)(CGImageRef, NSString*)) {
  static NSCache* cache;
  static dispatch_queue_t queue;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    cache = [NSCache new];
    cache.countLimit = 200;
    cache.totalCostLimit = 64 << 20; // bytes: large pictures don't stay for ever
    queue = dispatch_queue_create("lupine.images", DISPATCH_QUEUE_CONCURRENT);
  });
  NSString* key = headers.length ? [NSString stringWithFormat:@"%@\n%@", src, headers] : src;
  if ([src hasPrefix:@"/"] || [src hasPrefix:@"file://"]) {
    // a file may have another content later
    NSDictionary* about = [NSFileManager.defaultManager attributesOfItemAtPath:[src hasPrefix:@"/"] ? src : [NSURL URLWithString:src].path error:nil];
    key = [NSString stringWithFormat:@"%@\n%f %llu", src, about.fileModificationDate.timeIntervalSince1970, about.fileSize];
  }
  if (id hit = [cache objectForKey:key]) {
    done((__bridge CGImageRef)hit, nil);
    return;
  }
  void (^finish)(NSData*, NSString*) = ^(NSData* data, NSString* error) {
    dispatch_async(queue, ^{
      CGImageRef image = decodeImage(data);
      dispatch_async(dispatch_get_main_queue(), ^{
        if (image) [cache setObject:(__bridge id)image forKey:key cost:CGImageGetBytesPerRow(image) * CGImageGetHeight(image)];
        done(image, image ? nil : error ?: @"not an image");
        if (image) CGImageRelease(image);
      });
    });
  };
  if ([src hasPrefix:@"http"]) {
    NSURL* url = [NSURL URLWithString:src];
    if (!url) {
      done(nullptr, @"bad url");
      return;
    }
    // the cache of the system would show what is loaded with a session to requests without one
    static NSURLSession* uncached;
    static dispatch_once_t made;
    dispatch_once(&made, ^{
      NSURLSessionConfiguration* config = NSURLSessionConfiguration.ephemeralSessionConfiguration;
      config.URLCache = nil;
      config.HTTPCookieStorage = nil;
      config.HTTPShouldSetCookies = NO;
      uncached = [NSURLSession sessionWithConfiguration:config];
    });
    NSMutableURLRequest* request = [NSMutableURLRequest requestWithURL:url];
    if (headers.length) request.allHTTPHeaderFields = parseHeaders(headers);
    [[headers.length ? uncached : NSURLSession.sharedSession dataTaskWithRequest:request completionHandler:^(NSData* data, NSURLResponse* response, NSError* error) {
      const NSInteger status = [response isKindOfClass:NSHTTPURLResponse.class] ? ((NSHTTPURLResponse*)response).statusCode : 200;
      finish(status < 400 ? data : nil, error.localizedDescription ?: status >= 400 ? [NSString stringWithFormat:@"status %ld", (long)status] : nil);
    }] resume];
  } else {
    dispatch_async(queue, ^{ finish(dataOf(src), @"no such file"); });
  }
}

void AppleHost::fetch(int call, const Args& a) {
  NSURL* url = [NSURL URLWithString:toNS(arg(a, 1))];
  if (!url) return answer(call, false, std::string("bad url: ") + toString(arg(a, 1)));
  static NSURLSession* session;
  static LNFetches* fetches;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    fetches = [LNFetches new];
    // cookies are up to the app
    NSURLSessionConfiguration* config = NSURLSessionConfiguration.ephemeralSessionConfiguration;
    config.HTTPCookieStorage = nil;
    config.HTTPShouldSetCookies = NO;
    session = [NSURLSession sessionWithConfiguration:config delegate:fetches delegateQueue:nil];
  });
  NSMutableURLRequest* request = [NSMutableURLRequest requestWithURL:url];
  request.HTTPMethod = toNS(arg(a, 0));
  request.allHTTPHeaderFields = parseHeaders(toNS(arg(a, 2)));
  if (std::holds_alternative<Bytes>(arg(a, 3))) {
    const auto& body = toBytes(arg(a, 3));
    request.HTTPBody = [NSData dataWithBytes:body.data() length:body.size()];
  }
  LNFetch* f = [LNFetch new];
  f.max = toNumber(arg(a, 4));
  f.path = toNS(arg(a, 5));
  f.done = ^(NSData* data, NSHTTPURLResponse* http, NSString* error) {
    if (error || !http) {
      const std::string message = fromNS(error ?: @"no answer");
      dispatch_async(dispatch_get_main_queue(), ^{ answer(call, false, message); });
      return;
    }
    const long status = [http isKindOfClass:NSHTTPURLResponse.class] ? (long)http.statusCode : 200; // data:
    NSMutableString* head = [NSMutableString stringWithFormat:@"%ld\n%@", status, http.URL.absoluteString];
    if ([http isKindOfClass:NSHTTPURLResponse.class]) [http.allHeaderFields enumerateKeysAndObjectsUsingBlock:^(id key, id value, BOOL*) { [head appendFormat:@"\n%@: %@", key, value]; }];
    NSData* headData = [head dataUsingEncoding:NSUTF8StringEncoding];
    const uint32_t size = (uint32_t)headData.length;
    std::vector<uint8_t> out(4 + headData.length + data.length);
    std::memcpy(out.data(), &size, 4);
    std::memcpy(out.data() + 4, headData.bytes, headData.length);
    std::memcpy(out.data() + 4 + headData.length, data.bytes, data.length);
    Value result = makeBytes(std::move(out));
    dispatch_async(dispatch_get_main_queue(), ^{ answer(call, true, result); });
  };
  [fetches start:session request:request fetch:f];
}

void AppleHost::call(int call, const std::string& name, const Args& a) {
  if (name == "http.fetch") return fetch(call, a);
  if (name == "image.load") {
    loadImage(toNS(arg(a, 0)), toNS(arg(a, 1)), ^(CGImageRef image, NSString* error) {
      if (!image) return answer(call, false, fromNS(error));
      const int id = addImage(CGImageRetain(image));
      answer(call, true, std::to_string(id) + "," + std::to_string(CGImageGetWidth(image)) + "," + std::to_string(CGImageGetHeight(image)));
    });
    return;
  }
  if (name == "font.load") {
    NSString* family = toNS(arg(a, 0));
    NSString* src = toNS(arg(a, 1));
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
      NSData* data = dataOf(src);
      dispatch_async(dispatch_get_main_queue(), ^{
        NSString* error = data ? addFont(family, data) : @"no such file";
        answer(call, !error, error ? Value(fromNS(error)) : Value());
      });
    });
    return;
  }
  if (name == "canvas.pixels") {
    const Args copy = a;
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
      @autoreleasepool {
        CGContextRef context = paintCanvas(copy);
        const Value pixels = pixelsOf(context);
        CGContextRelease(context);
        dispatch_async(dispatch_get_main_queue(), ^{ answer(call, true, pixels); });
      }
    });
    return;
  }
  if (name == "canvas.png") {
    CGContextRef context = paintCanvas(a);
    CGImageRef image = CGBitmapContextCreateImage(context);
    CGContextRelease(context);
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
      NSMutableData* png = [NSMutableData data];
      CGImageDestinationRef to = CGImageDestinationCreateWithData((__bridge CFMutableDataRef)png, CFSTR("public.png"), 1, nullptr);
      CGImageDestinationAddImage(to, image, nullptr);
      CGImageDestinationFinalize(to);
      CFRelease(to);
      CGImageRelease(image);
      Value result = makeBytes(std::vector<uint8_t>((const uint8_t*)png.bytes, (const uint8_t*)png.bytes + png.length));
      dispatch_async(dispatch_get_main_queue(), ^{ answer(call, true, result); });
    });
    return;
  }
  if (name == "permission" && toString(arg(a, 0)) != "photos") {
    const bool camera = toString(arg(a, 0)) == "camera";
    [AVCaptureDevice requestAccessForMediaType:camera ? AVMediaTypeVideo : AVMediaTypeAudio completionHandler:^(BOOL granted) {
      dispatch_async(dispatch_get_main_queue(), ^{ answer(call, true, std::string(granted ? "granted" : "denied")); });
    }];
    return;
  }
  if (callPlatform(call, name, a)) return;
  const size_t dot = name.find('.');
  LNModule* m = dot == std::string::npos ? nil : modules_[toNS(name.substr(0, dot))];
  if (m && [m call:toNS(name.substr(dot + 1)) args:toObjects(a) done:^(id value, NSString* error) { answer(call, !error, error ? Value(fromNS(error)) : fromObject(value)); }]) return;
  answer(call, false, name + " is not available on " + platform());
}

} // namespace lupine
