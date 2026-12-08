// What iOS and macOS have in common: drawing with Core Graphics, images, network, storage.
#pragma once
#import <CoreGraphics/CoreGraphics.h>
#import <Foundation/Foundation.h>
#import <TargetConditionals.h>
#if TARGET_OS_OSX
#import <AppKit/AppKit.h>
#define LNFont NSFont
#define LNColor NSColor
#else
#import <UIKit/UIKit.h>
#define LNFont UIFont
#define LNColor UIColor
#endif

#import "module.h"

#include <lupine/host.h>
#include <lupine/runtime.h>

#include <string>
#include <unordered_map>
#include <vector>

@class AVPlayerItem;
@class AVPlayer;
// Tells when a video can be played (its size) or not (the error), as long as it lives.
@interface LNItemWatch : NSObject
- (instancetype)initWithItem:(AVPlayerItem*)item done:(void (^)(CGSize size, NSString* error))done;
@end
// Where a player is (4 times a second while it plays, and when it jumps) and whether it waits for data.
@interface LNPlayerWatch : NSObject
- (instancetype)initWithPlayer:(AVPlayer*)player;
@property(nonatomic, copy) void (^onProgress)(double position, double duration);
@property(nonatomic, copy) void (^onBuffering)(BOOL waiting);
- (void)progressNow; // sends where it is
- (void)stop;
@end

namespace lupine {

NSString* toNS(const Value& v);
std::string fromNS(NSString* s);
LNColor* toColor(const Value& v); // nil if it isn't a color
LNFont* makeFont(const std::string& family, double size, int weight, bool italic);
// fonts that the app has loaded; returns what is wrong, or nil
NSString* addFont(NSString* family, NSData* data);
LNFont* ownFont(const std::string& family, double size); // nil: none of them
int parseWeight(const std::string& weight);

struct GradientSpec {
  double angle = 180; // degrees, as in CSS
  std::vector<LNColor*> colors;
  std::vector<double> stops;
};
bool parseGradient(const std::string& css, GradientSpec& out);
// fills the box with the gradient, its line as in CSS (the corners of the box get the first and the last colour)
void paintGradient(CGContextRef context, const GradientSpec& g, CGRect box);
// "r,g,b,a" (0..255, not premultiplied, sRGB) of the pixel at x, y (from the top left) of an image; the test action 'pixel'
std::string pixelOf(CGImageRef image, double x, double y);
// "width,height,duration" of the onLoad of a video
std::string videoLoaded(CGSize size, AVPlayerItem* item);
struct ShadowSpec {
  double x = 0, y = 0, blur = 0;
  LNColor* color = nil;
};
NSArray* contentTypes(const std::string& mimeTypes); // of UTType, all files if empty
bool parseShadow(const std::string& css, ShadowSpec& out);
// text with parts of different looks, see toSpans in src/components.ts
extern NSString* const kSpanAttribute; // NSNumber: the id of a part that can be pressed
extern NSString* const kBackAttribute; // the background of a part, for paintBacks
void paintBacks(NSAttributedString* text, CGSize size, int lines, CGPoint origin);
// the id of the part at a point of a text with this size, -1: none; lines 0: any number
int spanAt(NSAttributedString* text, CGSize size, int lines, CGPoint point);
NSAttributedString* parseSpans(const std::string& spans, LNFont* font, LNColor* color, const std::string& family, double size, int weight, bool italic);

// everything that decides how a text looks
struct TextLook {
  std::string text, spans, family, align, decoration;
  double size = 14, lineHeight = 0, letterSpacing = 0;
  int weight = 400, lines = 0;
  bool italic = false;
  LNColor* color = nil;
  LNFont* font() const { return makeFont(family, size, weight, italic); }
  NSAttributedString* attributed() const;
  // true if the property is one of these
  bool set(const std::string& name, const Value& value);
};

// The commands of src/canvas.ts. The context has its origin at the top left.
struct Drawing {
  std::vector<float> data;
  NSArray<NSString*>* texts = @[];
  bool layer = false; // clearing and blending must not reach what is behind the canvas
  static Drawing make(const Bytes& bytes, const std::string& texts);
};
void paint(CGContextRef context, const Drawing& drawing);

// between Value and the objects of modules
id toObject(const Value& v);
Value fromObject(id o);

class AppleHost : public Host {
 public:
  AppleHost();
  void attach(Runtime* runtime) { runtime_ = runtime; }
  Runtime* runtime() const { return runtime_; }
  // the app has started; a link for a module
  void startModules();
  bool openUrl(NSURL* url);
  bool continueActivity(NSUserActivity* activity);
  virtual LNPlatformController* controllerForModules() = 0;

  Value callSync(const std::string& name, const Args& args) override;
  void call(int call, const std::string& name, const Args& args) override;
  void post(std::function<void()> task) override;
  std::string directory(const std::string& kind) override;
  bool decodeSound(const std::string& file, Sound& sound) override;
  bool readAsset(const std::string& name, std::vector<uint8_t>& data) override;
  std::shared_ptr<const uint8_t> mapAsset(const std::string& name, size_t& size) override;
  void setTimer(int timer, double ms) override;
  std::string language() override;
  Value getItem(const std::string& key) override;
  void setItem(const std::string& key, const Value& value) override;
  void log(int level, const std::string& message) override;

  // an Image component: answers with the picture (cached) or nil; on the main thread. headers: "Name: value" lines
  static void loadImage(NSString* src, NSString* headers, void (^done)(CGImageRef image, NSString* error));
  static NSDictionary<NSString*, NSString*>* parseHeaders(NSString* lines);

 protected:
  // platform functions that differ; false: no such function
  virtual bool callPlatform(int call, const std::string& name, const Args& args) = 0;
  virtual CGPoint positionInWindow(int node) = 0;
  // a view of a module, or nil
  LNPlatformView<LNModuleView>* moduleView(int node, const std::string& type);
  void answer(int call, bool ok, Value value) {
    if (runtime_) runtime_->answer(call, ok, value);
  }
  void emit(int node, const char* event, Value payload) {
    if (runtime_) runtime_->dispatchEvent(node, event, payload);
  }
  Runtime* runtime_ = nullptr;

 private:
  void fetch(int call, const Args& args);
  id<LNModuleHost> bridge_;
  NSMutableDictionary<NSString*, LNModule*>* modules_; // by area
};

} // namespace lupine
