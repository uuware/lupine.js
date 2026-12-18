#pragma once
#import <AVFoundation/AVFoundation.h>
#import <AppKit/AppKit.h>
#import <QuartzCore/QuartzCore.h>
#import <WebKit/WebKit.h>
#include <apple/apple_host.h>
#include <unordered_map>

// the window tells the focus as soon as a text field becomes the first responder
void lnFocusMoved(NSResponder* responder);

@interface LNView : NSView
@property(nonatomic, copy) void (^onPress)(void);
@property(nonatomic, copy) void (^onLongPress)(void);
@property(nonatomic, copy) void (^onTouch)(NSString* text);
@property(nonatomic, copy) void (^onSpan)(int id); // of a text
@property(nonatomic, copy) void (^onHover)(BOOL inside);
@property(nonatomic, copy) void (^onWheel)(NSString* text); // "dx,dy,x,y"
@property(nonatomic) BOOL feedback;
@property(nonatomic) BOOL catchTouches;
@property(nonatomic) BOOL through; // pointerEvents none
@property(nonatomic) BOOL boxNone;
@end

namespace lupine {

// Maps the standard components to AppKit controls.
class MacHost : public AppleHost {
 public:
  explicit MacHost(LNView* root);

  const char* platform() const override { return "macos"; }
  void createView(int node, const std::string& type) override;
  void destroyView(int node) override;
  void insertView(int parent, int child, int index) override;
  void detachView(int parent, int child) override;
  void setProp(int node, const std::string& name, const Value& value) override;
  void setPadding(int node, const Insets& padding) override;
  void listen(int node, const std::string& event) override;
  void setFrame(int node, const Rect& frame) override;
  void setTranslate(int node, float x, float y) override;
  void setContentSize(int node, const Size& size) override;
  Size measure(int node, float maxWidth, float maxHeight) override;
  void command(int node, const std::string& name, const Value& value) override;
  void draw(int node, Bytes commands, const std::string& texts) override;
  void fontsChanged() override;
  void requestFrame() override;
#if LUPINE_TESTING
  Value test(int node, const std::string& action, const Value& arg) override;
#endif

  struct Entry {
    std::string type;
    NSView* view = nil;       // what is placed in the parent
    NSView* container = nil;  // where children go
    NSTextField* label = nil; // text and input
    NSTextView* area = nil;   // textarea
    NSMutableArray<NSView*>* children = nil;
    id target = nil; // action target / delegate
    TextLook look;
    Insets padding;
    Rect frame;
    double transition = 0; // ms
    double value = 0, scale = 1, rotate = 0, scaleX = 1, scaleY = 1, rotateX = 0, rotateY = 0;
    float translateX = 0, translateY = 0;
    bool module = false; // a view of a plugin
    bool translated = false, paging = false, paused = false, loop = false;
    int page = 0, pageTarget = -1;
    double snap = 0; // stops at multiples of it
    int scrolls = 0;
    double corners[4] = {-1, -1, -1, -1}, radius = 0;
    CAGradientLayer* gradient = nil;
    NSView* border = nil; // of a scroll view, over what it shows
    std::string placeholder, src, headers;
    NSColor* placeholderColor = nil;
    bool contentSizeOn = false, contentSizeDue = false;
    std::string contentSize; // the last one sent
  };

 private:
  LNPlatformController* controllerForModules() override;
  bool callPlatform(int call, const std::string& name, const Args& args) override;
  CGPoint positionInWindow(int node) override;
  void updateText(Entry& e);
  void layoutLabel(Entry& e);
  void place(Entry& e, bool animated);
  void transform(Entry& e);
  void sendContentSize(int node);
  void updateCorners(Entry& e);
  void updatePlaceholder(Entry& e);
  void scrollToPage(Entry& e, bool animated);
  void scrollTo(int node, NSPoint to, bool animated);
  void rest(int node);
  void setSource(int node, const std::string& src);

  std::unordered_map<int, Entry> views_;
  NSTimer* frames_ = nil;
  id awake_ = nil;
};

} // namespace lupine
