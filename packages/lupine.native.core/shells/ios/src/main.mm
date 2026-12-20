#import "host.h"

@interface LNController : UIViewController <UIGestureRecognizerDelegate>
@end

@implementation LNController {
  UIView* _root;
  CGRect _keyboard;
  BOOL _dark;
  int _bar; // of the app: 1 light, 2 dark
  UIInterfaceOrientationMask _orientations;
  std::unique_ptr<lupine::IosHost> _host;
  std::unique_ptr<lupine::Runtime> _runtime;
}

- (void)viewDidLoad {
  [super viewDidLoad];
  self.view.backgroundColor = UIColor.systemBackgroundColor;
  _root = [UIView new];
  [self.view addSubview:_root];
  _host = std::make_unique<lupine::IosHost>(_root, self);
  _runtime = std::make_unique<lupine::Runtime>(*_host, (float)UIScreen.mainScreen.scale);
  _host->attach(_runtime.get());
  __weak LNController* weakSelf = self;
  _host->onAppearance = ^(bool dark) {
    LNController* me = weakSelf;
    if (!me) return;
    me->_dark = dark;
    me.overrideUserInterfaceStyle = dark ? UIUserInterfaceStyleDark : UIUserInterfaceStyleLight;
    [me setNeedsStatusBarAppearanceUpdate];
  };
  _host->onStatusBar = ^(bool light) {
    LNController* me = weakSelf;
    if (!me) return;
    me->_bar = light ? 1 : 2;
    [me setNeedsStatusBarAppearanceUpdate];
  };
  _host->onOrientation = ^(NSString* o) {
    LNController* me = weakSelf;
    if (!me) return;
    me->_orientations = [o isEqualToString:@"portrait"] ? UIInterfaceOrientationMaskPortrait : [o isEqualToString:@"landscape"] ? UIInterfaceOrientationMaskLandscape : UIInterfaceOrientationMaskAllButUpsideDown;
    if (@available(iOS 16.0, *)) {
      [me setNeedsUpdateOfSupportedInterfaceOrientations];
      UIWindowScene* scene = me.view.window.windowScene;
      if (scene) [scene requestGeometryUpdateWithPreferences:[[UIWindowSceneGeometryPreferencesIOS alloc] initWithInterfaceOrientations:me->_orientations] errorHandler:nil];
    } else {
      [UIViewController attemptRotationToDeviceOrientation];
    }
  };
  [self update];

  for (NSNotificationName name in @[ UIApplicationDidBecomeActiveNotification, UIApplicationDidEnterBackgroundNotification ])
    [NSNotificationCenter.defaultCenter addObserverForName:name object:nil queue:nil usingBlock:^(NSNotification* note) {
      LNController* me = weakSelf;
      if (me && me->_runtime) me->_runtime->dispatchEvent(0, "appState", std::string([note.name isEqualToString:UIApplicationDidBecomeActiveNotification] ? "active" : "background"));
    }];

  NSString* path = [NSBundle.mainBundle pathForResource:@"app" ofType:@LUPINE_CODE] ?: [NSBundle.mainBundle pathForResource:@"app" ofType:@"js"];
  NSData* code = path ? [NSData dataWithContentsOfFile:path] : nil;
  if (code) _runtime->run(std::string((const char*)code.bytes, code.length), path.lastPathComponent.UTF8String);
  else _host->log(3, "app.js / app." LUPINE_CODE " not found in the bundle");

  // a tap beside the field closes the keyboard
  UITapGestureRecognizer* tap = [[UITapGestureRecognizer alloc] initWithTarget:self action:@selector(closeKeyboard)];
  tap.cancelsTouchesInView = NO;
  tap.delegate = self;
  [self.view addGestureRecognizer:tap];

  _host->startModules();
  [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(keyboard:) name:UIKeyboardWillChangeFrameNotification object:nil];
}

- (UIInterfaceOrientationMask)supportedInterfaceOrientations { return _orientations ?: UIInterfaceOrientationMaskAllButUpsideDown; }

- (void)openURL:(NSURL*)url {
  if (_host && _host->openUrl(url)) return;
  if (_runtime) _runtime->dispatchEvent(0, "url", std::string(url.absoluteString.UTF8String));
}

- (BOOL)continueActivity:(NSUserActivity*)activity {
  if (_host && _host->continueActivity(activity)) return YES;
  if (activity.webpageURL) [self openURL:activity.webpageURL];
  return activity.webpageURL != nil;
}

- (void)closeKeyboard { [self.view endEditing:YES]; }
// not on what reacts to it, for example a button that sends the text
- (BOOL)gestureRecognizer:(UIGestureRecognizer*)tap shouldReceiveTouch:(UITouch*)touch {
  for (UIView* v = touch.view; v && v != self.view; v = v.superview)
    if ([v isKindOfClass:UIControl.class] || [v conformsToProtocol:@protocol(UITextInput)] || [v isKindOfClass:WKWebView.class] || ([v isKindOfClass:LNView.class] && ((LNView*)v).onPress)) return NO;
  return YES;
}
- (BOOL)gestureRecognizer:(UIGestureRecognizer*)a shouldRecognizeSimultaneouslyWithGestureRecognizer:(UIGestureRecognizer*)b { return YES; }

- (void)keyboard:(NSNotification*)note {
  _keyboard = [note.userInfo[UIKeyboardFrameEndUserInfoKey] CGRectValue];
  [self update];
}

- (void)viewDidLayoutSubviews {
  [super viewDidLayoutSubviews];
  [self update];
}

- (void)viewSafeAreaInsetsDidChange {
  [super viewSafeAreaInsetsDidChange];
  [self update];
}

- (void)traitCollectionDidChange:(UITraitCollection*)previous {
  [super traitCollectionDidChange:previous];
  [self update];
}

- (void)update {
  if (!_runtime) return;
  const CGSize size = self.view.bounds.size;
  _root.frame = self.view.bounds;
  const UIEdgeInsets safe = self.view.safeAreaInsets;
  CGFloat bottom = safe.bottom;
  const CGRect keyboard = [self.view convertRect:_keyboard fromView:nil];
  if (!CGRectIsEmpty(keyboard)) bottom = MAX(bottom, size.height - CGRectGetMinY(keyboard));
  _runtime->setWindow({(float)size.width, (float)size.height, {(float)safe.top, (float)safe.right, (float)bottom, (float)safe.left},
                       UIScreen.mainScreen.traitCollection.userInterfaceStyle == UIUserInterfaceStyleDark});
}

- (UIStatusBarStyle)preferredStatusBarStyle { return (_bar ? _bar == 1 : _dark) ? UIStatusBarStyleLightContent : UIStatusBarStyleDarkContent; }

@end

@interface AppDelegate : UIResponder <UIApplicationDelegate>
@property(nonatomic, strong) UIWindow* window;
@end

@implementation AppDelegate
- (BOOL)application:(UIApplication*)app didFinishLaunchingWithOptions:(NSDictionary*)options {
#if LUPINE_TESTING
  // lupine-native test on an iPhone installs over the app (an uninstall would take the permissions, such as the local
  // network, and ask again each time) and starts it with --lupine-fresh: what the app kept goes, as after an uninstall
  if ([NSProcessInfo.processInfo.arguments containsObject:@"--lupine-fresh"]) {
    [NSUserDefaults.standardUserDefaults removePersistentDomainForName:NSBundle.mainBundle.bundleIdentifier];
    NSFileManager* files = NSFileManager.defaultManager;
    for (NSString* dir in @[ @"Documents", @"Library/Caches", @"Library/Application Support", @"tmp" ]) {
      NSString* full = [NSHomeDirectory() stringByAppendingPathComponent:dir];
      for (NSString* name in [files contentsOfDirectoryAtPath:full error:nil] ?: @[]) [files removeItemAtPath:[full stringByAppendingPathComponent:name] error:nil];
    }
  }
#endif
  self.window = [[UIWindow alloc] initWithFrame:UIScreen.mainScreen.bounds];
  self.window.rootViewController = [LNController new];
  [self.window makeKeyAndVisible];
  [self coverWithSplash];
  return YES;
}
// The launch screen (UILaunchScreen: its color and picture) stays over the app until its first page is there: right
// after the first render, or, when the app keeps it (splash.keep: the first page loads its data), until splash.done;
// 10 s at most.
- (void)coverWithSplash {
  NSDictionary* launch = [NSBundle.mainBundle objectForInfoDictionaryKey:@"UILaunchScreen"];
  NSString* colorName = [launch isKindOfClass:NSDictionary.class] ? launch[@"UIColorName"] : nil;
  NSString* imageName = [launch isKindOfClass:NSDictionary.class] ? launch[@"UIImageName"] : nil;
  UIView* cover = [[UIView alloc] initWithFrame:self.window.bounds];
  cover.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
  cover.backgroundColor = (colorName ? [UIColor colorNamed:colorName] : nil) ?: UIColor.systemBackgroundColor;
  UIImage* image = imageName ? [UIImage imageNamed:imageName] : nil;
  if (image) {
    UIImageView* picture = [[UIImageView alloc] initWithImage:image];
    picture.center = CGPointMake(CGRectGetMidX(cover.bounds), CGRectGetMidY(cover.bounds));
    picture.autoresizingMask = UIViewAutoresizingFlexibleLeftMargin | UIViewAutoresizingFlexibleRightMargin | UIViewAutoresizingFlexibleTopMargin | UIViewAutoresizingFlexibleBottomMargin;
    [cover addSubview:picture];
  }
  [self.window addSubview:cover];
  __weak UIView* weakCover = cover;
  __block id observer = nil;
  void (^gone)(void) = ^{
    UIView* c = weakCover;
    if (!c || c.tag == 1) return;
    c.tag = 1;
    if (observer) [NSNotificationCenter.defaultCenter removeObserver:observer];
    [UIView animateWithDuration:0.2 animations:^{ c.alpha = 0; } completion:^(BOOL) { [c removeFromSuperview]; }];
  };
  observer = [NSNotificationCenter.defaultCenter addObserverForName:@"LupineSplash" object:nil queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification* n) {
    if ([n.object isEqual:@"done"]) gone();
  }];
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(10 * NSEC_PER_SEC)), dispatch_get_main_queue(), gone);
}
- (BOOL)application:(UIApplication*)app openURL:(NSURL*)url options:(NSDictionary*)options {
  [(LNController*)self.window.rootViewController openURL:url];
  return YES;
}
- (BOOL)application:(UIApplication*)app continueUserActivity:(NSUserActivity*)activity restorationHandler:(void (^)(NSArray<id<UIUserActivityRestoring>>*))restore {
  return [(LNController*)self.window.rootViewController continueActivity:activity];
}
@end

int main(int argc, char* argv[]) {
  @autoreleasepool {
    return UIApplicationMain(argc, argv, nil, NSStringFromClass(AppDelegate.class));
  }
}
