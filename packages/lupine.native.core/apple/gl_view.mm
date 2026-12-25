// gl.view: OpenGL ES 3 in a CAEAGLLayer (iOS), OpenGL 4.1 in IOSurfaces that are the contents of a layer (macOS).
#define GL_SILENCE_DEPRECATION
#define GLES_SILENCE_DEPRECATION
#import "module.h"
#import <QuartzCore/QuartzCore.h>
#if TARGET_OS_OSX
#import <IOSurface/IOSurface.h>
#import <OpenGL/CGLIOSurface.h>
#import <OpenGL/OpenGL.h>
#else
#import <OpenGLES/EAGL.h>
#import <OpenGLES/EAGLDrawable.h>
#endif

#include <dlfcn.h>
#include <lupine/gl.h>

#include <stdexcept>

using namespace lupine;

namespace {

#if TARGET_OS_OSX

class LayerSurface : public gl::Surface {
 public:
  explicit LayerSurface(CALayer* layer) : layer_(layer) {
    const CGLPixelFormatAttribute wanted[] = {kCGLPFAOpenGLProfile, (CGLPixelFormatAttribute)kCGLOGLPVersion_GL4_Core, kCGLPFAAllowOfflineRenderers, kCGLPFAAccelerated, (CGLPixelFormatAttribute)0};
    CGLPixelFormatObj format = nullptr;
    GLint count = 0;
    CGLChoosePixelFormat(wanted, &format, &count);
    if (format) CGLCreateContext(format, nullptr, &context_);
    if (format) CGLDestroyPixelFormat(format);
    if (!context_) throw std::runtime_error("OpenGL is not available");
  }
  ~LayerSurface() override {
    if (CGLGetCurrentContext() == context_) CGLSetCurrentContext(nullptr);
    CGLDestroyContext(context_);
    for (auto& p : pictures_)
      if (p.surface) CFRelease(p.surface);
  }
  bool makeCurrent() override { return CGLSetCurrentContext(context_) == kCGLNoError; }
  void* find(const char* name) override {
    static void* library = dlopen("/System/Library/Frameworks/OpenGL.framework/OpenGL", RTLD_LAZY);
    return dlsym(library, name);
  }
  bool present(gl::Context& c) override {
    Picture* p = &pictures_[next_];
    for (int i = 0; i < kCount && p->surface && IOSurfaceIsInUse(p->surface); i++) p = &pictures_[next_ = (next_ + 1) % kCount];
    next_ = (next_ + 1) % kCount;
    if (!p->surface || (int)IOSurfaceGetWidth(p->surface) != c.width() || (int)IOSurfaceGetHeight(p->surface) != c.height()) make(*p, c);
    c.copyTo(p->framebuffer, c.width(), c.height(), true);
    c.gl.Flush();
    layer_.contents = (__bridge id)p->surface;
    return true;
  }

 private:
  static constexpr int kCount = 3;
  struct Picture {
    IOSurfaceRef surface = nullptr;
    gl::GLuint texture = 0, framebuffer = 0;
  };
  void make(Picture& p, gl::Context& c) {
    const int w = c.width(), h = c.height();
    if (p.surface) CFRelease(p.surface);
    p.surface = IOSurfaceCreate((__bridge CFDictionaryRef)@{
      (id)kIOSurfaceWidth : @(w), (id)kIOSurfaceHeight : @(h), (id)kIOSurfaceBytesPerElement : @4, (id)kIOSurfacePixelFormat : @((uint32_t)'BGRA')});
    IOSurfaceSetValue(p.surface, CFSTR("IOSurfaceColorSpace"), kCGColorSpaceSRGB);
    if (!p.texture) c.gl.GenTextures(1, &p.texture);
    if (!p.framebuffer) c.gl.GenFramebuffers(1, &p.framebuffer);
    GLint bound = 0;
    c.gl.GetIntegerv(0x84F6, &bound); // TEXTURE_BINDING_RECTANGLE
    c.gl.BindTexture(gl::kTextureRectangle, p.texture);
    CGLTexImageIOSurface2D(context_, gl::kTextureRectangle, gl::kRgba8, w, h, gl::kBgra, 0x8367, p.surface, 0); // UNSIGNED_INT_8_8_8_8_REV
    c.gl.BindFramebuffer(gl::kDrawFramebuffer, p.framebuffer);
    c.gl.FramebufferTexture2D(gl::kDrawFramebuffer, gl::kColorAttachment0, gl::kTextureRectangle, p.texture, 0);
    c.gl.BindTexture(gl::kTextureRectangle, bound);
  }
  CALayer* layer_;
  CGLContextObj context_ = nullptr;
  Picture pictures_[kCount];
  int next_ = 0;
};

#else

class LayerSurface : public gl::Surface {
 public:
  explicit LayerSurface(CALayer* layer) : layer_((CAEAGLLayer*)layer) {
    context_ = [[EAGLContext alloc] initWithAPI:kEAGLRenderingAPIOpenGLES3];
    if (!context_) throw std::runtime_error("OpenGL ES 3 is not available");
  }
  ~LayerSurface() override {
    if (EAGLContext.currentContext == context_) [EAGLContext setCurrentContext:nil];
  }
  bool makeCurrent() override { return [EAGLContext setCurrentContext:context_]; }
  void* find(const char* name) override {
    static void* library = dlopen("/System/Library/Frameworks/OpenGLES.framework/OpenGLES", RTLD_LAZY);
    return dlsym(library, name);
  }
  bool present(gl::Context& c) override {
    const CGSize size = layer_.bounds.size;
    if (size.width < 1 || size.height < 1) return false;
    gl::GLint bound = 0;
    c.gl.GetIntegerv(gl::kRenderbufferBinding, &bound);
    if (!buffer_) {
      c.gl.GenRenderbuffers(1, &buffer_);
      c.gl.GenFramebuffers(1, &framebuffer_);
    }
    c.gl.BindRenderbuffer(gl::kRenderbuffer, buffer_);
    if (!CGSizeEqualToSize(size, size_)) {
      size_ = size;
      [context_ renderbufferStorage:gl::kRenderbuffer fromDrawable:layer_];
      c.gl.GetRenderbufferParameteriv(gl::kRenderbuffer, 0x8D42, &width_);
      c.gl.GetRenderbufferParameteriv(gl::kRenderbuffer, 0x8D43, &height_);
      c.gl.BindFramebuffer(gl::kDrawFramebuffer, framebuffer_);
      c.gl.FramebufferRenderbuffer(gl::kDrawFramebuffer, gl::kColorAttachment0, gl::kRenderbuffer, buffer_);
    }
    c.copyTo(framebuffer_, width_, height_, false);
    [context_ presentRenderbuffer:gl::kRenderbuffer];
    c.gl.BindRenderbuffer(gl::kRenderbuffer, bound);
    return true;
  }

 private:
  CAEAGLLayer* layer_;
  EAGLContext* context_;
  gl::GLuint buffer_ = 0, framebuffer_ = 0;
  gl::GLint width_ = 0, height_ = 0;
  CGSize size_ = CGSizeZero;
};

#endif

} // namespace

@interface LNGLView : LNPlatformView <LNModuleView>
@property(nonatomic, copy) void (^emit)(NSString* event, id payload);
@end

@implementation LNGLView {
  std::shared_ptr<gl::Context> _context;
  gl::Options _options;
  BOOL _gone;
}
#if TARGET_OS_OSX
- (instancetype)init {
  if ((self = [super init])) {
    self.wantsLayer = YES;
    self.layerContentsRedrawPolicy = NSViewLayerContentsRedrawNever;
    self.layer.contentsGravity = kCAGravityResize;
  }
  return self;
}
// touches are up to the view around it
- (NSView*)hitTest:(NSPoint)point { return nil; }
#else
+ (Class)layerClass { return CAEAGLLayer.class; }
- (instancetype)init {
  if ((self = [super init])) {
    self.userInteractionEnabled = NO;
    self.contentScaleFactor = UIScreen.mainScreen.scale;
    // the GPU isn't ours in the background
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(pause) name:UIApplicationDidEnterBackgroundNotification object:nil];
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(resume) name:UIApplicationWillEnterForegroundNotification object:nil];
  }
  return self;
}
- (void)pause {
  if (!_context || !_context->use()) return;
  _context->gl.Finish();
  _context->paused = true;
}
- (void)resume {
  if (_context) _context->paused = false;
}
#endif

- (void)setProp:(NSString*)name value:(id)value {
  if ([name isEqualToString:@"antialias"]) _options.antialias = [value boolValue];
  else if ([name isEqualToString:@"alpha"]) _options.alpha = [value boolValue];
}

- (void)listen:(NSString*)event {
  if (![event isEqualToString:@"context"]) return;
  // with all properties, and in a turn of its own
  dispatch_async(dispatch_get_main_queue(), ^{ [self open]; });
}

- (void)open {
  if (_gone) return;
  _options.es = !TARGET_OS_OSX;
#if TARGET_OS_OSX
  self.layer.opaque = !_options.alpha;
#else
  // an opaque layer goes to the screen by a way of its own on iOS, and then every third picture comes too late (40
  // instead of 60 a second), however little is drawn. Without alpha all pixels are opaque anyway, see copyTo
  self.layer.opaque = NO;
#endif
  try {
    _context = gl::Context::open(std::make_unique<LayerSurface>(self.layer), _options);
  } catch (const std::exception& e) {
    self.emit(@"error", @(e.what()));
    return;
  }
#if TARGET_OS_OSX
  const CGFloat scale = (self.window ?: NSApp.mainWindow).backingScaleFactor ?: NSScreen.mainScreen.backingScaleFactor;
#else
  const CGFloat scale = self.contentScaleFactor;
#endif
  self.emit(@"context", [NSString stringWithFormat:@"%d,%g", _context->id, scale]);
}

- (void)removed {
  _gone = YES;
  if (_context) _context->close();
}
@end

@interface LNGLModule : LNModule
@end
@implementation LNGLModule
LN_MODULE
+ (NSString*)area { return @"gl"; }
+ (NSArray<NSString*>*)viewTypes { return @[ @"gl.view" ]; }
- (LNPlatformView<LNModuleView>*)viewOfType:(NSString*)type emit:(void (^)(NSString*, id))emit {
  LNGLView* view = [LNGLView new];
  view.emit = emit;
  return view;
}
@end
