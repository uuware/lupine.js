#pragma once
#import <AVFoundation/AVFoundation.h>
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
#include <apple/apple_host.h>
#include <unordered_map>

@interface LNView : UIView
@property(nonatomic, copy) void (^onPress)(void);
@property(nonatomic, copy) void (^onTouch)(NSString* text);
@property(nonatomic, copy) void (^onSpan)(int id); // of a text
@property(nonatomic) BOOL feedback;
@property(nonatomic) char grab; // a touch that moves: 1 anyhow, 'x' or 'y' that way
@property(nonatomic) BOOL boxNone;
@end

namespace lupine {

// Maps the standard components to UIKit controls.
class IosHost : public AppleHost {
 public:
  IosHost(UIView* root, UIViewController* controller);
  void (^onAppearance)(bool dark) = nil;
  void (^onOrientation)(NSString* orientation) = nil;
  void (^onStatusBar)(bool light) = nil;

  const char* platform() const override { return "ios"; }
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
    UIView* view = nil;
    UILabel* label = nil;     // text
    UITextField* field = nil; // input
    UITextView* area = nil;   // textarea
    id target = nil;
    TextLook look;
    Insets padding;
    Rect frame;
    double transition = 0; // ms
    double step = 0, value = 0, scale = 1, rotate = 0, scaleX = 1, scaleY = 1, rotateX = 0, rotateY = 0;
    float translateX = 0, translateY = 0;
    bool module = false; // a view of a plugin
    bool translated = false;
    int page = 0, maxLength = 0;
    double corners[4] = {-1, -1, -1, -1}, radius = 0;
    CAGradientLayer* gradient = nil;
    std::string placeholder, src, headers;
    LNColor* placeholderColor = nil;
    bool paused = false, loop = false, muted = false;
    bool contentSizeOn = false, contentSizeDue = false;
    std::string contentSize; // the last one sent
  };

 private:
  LNPlatformController* controllerForModules() override;
  bool callPlatform(int call, const std::string& name, const Args& args) override;
  CGPoint positionInWindow(int node) override;
  void updateText(Entry& e);
  void layoutLabel(Entry& e);
  void updatePlaceholder(Entry& e);
  void updateTransform(Entry& e, bool animated);
  void sendContentSize(int node);
  void updateCorners(Entry& e);
  void setSource(int node, const std::string& src);

  std::unordered_map<int, Entry> views_;
  __weak UIViewController* controller_;
  id frames_ = nil;
  id picker_ = nil;
};

} // namespace lupine
