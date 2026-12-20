#import <apple/module.h>
#import <objc/runtime.h>
#import <UIKit/UIKit.h>

// Push notifications on iOS: the device token of APNs. iOS gives it to the delegate of the application, so the two
// methods for it are added to the delegate's class when the app starts. A tapped notification reaches onNotification
// through the delegate of the notifications of lupine.native.core (its data: userInfo.lupine, see lupine.api/push).

typedef void (^LNAnswer)(id value, NSString* error);

@interface LNPush : LNModule
@end

static __weak LNPush* current;
static NSMutableArray<LNAnswer>* waiting;
static NSString* lastToken;

static void answerAll(NSString* token, NSString* error) {
  NSArray<LNAnswer>* list = waiting.copy;
  [waiting removeAllObjects];
  for (LNAnswer done in list) done(token, error);
}

static void didRegister(id self, SEL _cmd, UIApplication* app, NSData* data) {
  NSMutableString* hex = [NSMutableString stringWithCapacity:data.length * 2];
  const unsigned char* bytes = data.bytes;
  for (NSUInteger i = 0; i < data.length; i++) [hex appendFormat:@"%02x", bytes[i]];
  const BOOL changed = lastToken && ![lastToken isEqualToString:hex];
  lastToken = hex;
  answerAll(hex, nil);
  if (changed) [current.host emit:@"push.token" payload:hex];
}

static void didFail(id self, SEL _cmd, UIApplication* app, NSError* error) {
  answerAll(nil, [NSString stringWithFormat:@"push: %@", error.localizedDescription]);
}

@implementation LNPush
LN_MODULE
+ (NSString*)area { return @"push"; }

- (void)start {
  current = self;
  waiting = [NSMutableArray array];
  Class c = [UIApplication.sharedApplication.delegate class];
  if (!c) return;
  class_addMethod(c, @selector(application:didRegisterForRemoteNotificationsWithDeviceToken:), (IMP)didRegister, "v@:@@");
  class_addMethod(c, @selector(application:didFailToRegisterForRemoteNotificationsWithError:), (IMP)didFail, "v@:@@");
}

- (BOOL)call:(NSString*)name args:(NSArray*)args done:(LNAnswer)done {
  if ([name isEqualToString:@"token"]) {
    if (lastToken) return done(lastToken, nil), YES;
    [waiting addObject:done];
    // (again each time the app starts: the token may have changed)
    if (waiting.count == 1) [UIApplication.sharedApplication registerForRemoteNotifications];
  } else if ([name isEqualToString:@"stop"]) {
    [UIApplication.sharedApplication unregisterForRemoteNotifications];
    lastToken = nil;
    done(nil, nil);
  } else {
    return NO;
  }
  return YES;
}
@end
