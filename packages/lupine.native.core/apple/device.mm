// Built-in modules of iOS and macOS: device, network, secure, biometrics, speech, motion. See src/device.ts.
#import "module.h"

#import <AVFoundation/AVFoundation.h>
#import <LocalAuthentication/LocalAuthentication.h>
#import <Network/Network.h>
#import <Security/Security.h>
#import <StoreKit/StoreKit.h>
#import <sys/sysctl.h>
#include <stdexcept>
#if !TARGET_OS_OSX
#import <AudioToolbox/AudioToolbox.h>
#import <CoreHaptics/CoreHaptics.h>
#import <CoreMotion/CoreMotion.h>
#endif

typedef void (^LNDone)(id value, NSString* error);

static LNDone onMain(LNDone done) {
  return ^(id value, NSString* error) { dispatch_async(dispatch_get_main_queue(), ^{ done(value, error); }); };
}

// ---- device

@interface LNDevice : LNModule
@end

@implementation LNDevice {
#if !TARGET_OS_OSX
  CHHapticEngine* _haptics;
#endif
}
LN_MODULE
+ (NSString*)area { return @"device"; }

- (id)callSync:(NSString*)name args:(NSArray*)args {
  if (![name isEqualToString:@"info"]) return [super callSync:name args:args];
  char model[64] = "";
  size_t size = sizeof model;
  const NSOperatingSystemVersion v = NSProcessInfo.processInfo.operatingSystemVersion;
  NSString* os = [NSString stringWithFormat:v.patchVersion ? @"%ld.%ld.%ld" : @"%ld.%ld", (long)v.majorVersion, (long)v.minorVersion, (long)v.patchVersion];
#if TARGET_OS_OSX
  sysctlbyname("hw.model", model, &size, nullptr, 0);
  const BOOL tablet = NO;
  const double scale = self.host.controller.backingScaleFactor, fontScale = 1;
  const BOOL still = NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceMotion;
#else
  sysctlbyname("hw.machine", model, &size, nullptr, 0);
  if (const char* simulated = getenv("SIMULATOR_MODEL_IDENTIFIER")) strlcpy(model, simulated, sizeof model);
  const BOOL tablet = UIDevice.currentDevice.userInterfaceIdiom == UIUserInterfaceIdiomPad;
  const double scale = UIScreen.mainScreen.scale, fontScale = [UIFont preferredFontForTextStyle:UIFontTextStyleBody].pointSize / 17;
  const BOOL still = UIAccessibilityIsReduceMotionEnabled();
#endif
  NSDictionary* info = NSBundle.mainBundle.infoDictionary;
  const BOOL clock24 = ![[NSDateFormatter dateFormatFromTemplate:@"j" options:0 locale:NSLocale.currentLocale] containsString:@"a"];
  return [@[ os, @(model), @"Apple", info[@"CFBundleShortVersionString"] ?: @"", info[@"CFBundleIdentifier"] ?: @"", tablet ? @"1" : @"0", @(scale), NSTimeZone.localTimeZone.name, clock24 ? @"1" : @"0", @(fontScale), still ? @"1" : @"0" ] componentsJoinedByString:@"\n"];
}

- (BOOL)call:(NSString*)name args:(NSArray*)args done:(LNDone)done {
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
#if TARGET_OS_OSX
  if ([name isEqualToString:@"openSettings"]) [NSWorkspace.sharedWorkspace openURL:[NSURL URLWithString:@"x-apple.systempreferences:com.apple.preference.security?Privacy"]];
  else if ([name isEqualToString:@"requestReview"]) [SKStoreReviewController requestReview];
  else return NO;
#else
  if ([name isEqualToString:@"brightness"]) return done(@(UIScreen.mainScreen.brightness), nil), YES;
  if ([name isEqualToString:@"volume"]) return done(@(AVAudioSession.sharedInstance.outputVolume), nil), YES;
  if ([name isEqualToString:@"setBrightness"]) {
    if ([args[0] doubleValue] >= 0) UIScreen.mainScreen.brightness = [args[0] doubleValue];
  } else if ([name isEqualToString:@"openSettings"]) [UIApplication.sharedApplication openURL:[NSURL URLWithString:UIApplicationOpenSettingsURLString] options:@{} completionHandler:nil];
  else if ([name isEqualToString:@"requestReview"]) [SKStoreReviewController requestReviewInScene:self.host.controller.view.window.windowScene];
  else if ([name isEqualToString:@"vibrate"]) [self vibrate:[LNText(args, 0) componentsSeparatedByString:@","]];
  else return NO;
#endif
#pragma clang diagnostic pop
  done(nil, nil);
  return YES;
}

#if !TARGET_OS_OSX
- (void)vibrate:(NSArray<NSString*>*)pattern { // ms: on, off, on ...
  [_haptics stopWithCompletionHandler:nil];
  NSMutableArray* events = [NSMutableArray array];
  CHHapticEventParameter* strong = [[CHHapticEventParameter alloc] initWithParameterID:CHHapticEventParameterIDHapticIntensity value:1];
  double at = 0;
  for (NSUInteger i = 0; i < pattern.count; i++) {
    const double seconds = pattern[i].doubleValue / 1000;
    if (i % 2 == 0 && seconds > 0) [events addObject:[[CHHapticEvent alloc] initWithEventType:CHHapticEventTypeHapticContinuous parameters:@[ strong ] relativeTime:at duration:seconds]];
    at += seconds;
  }
  if (!events.count) return;
  if (!CHHapticEngine.capabilitiesForHardware.supportsHaptics) return AudioServicesPlaySystemSound(kSystemSoundID_Vibrate);
  _haptics = [[CHHapticEngine alloc] initAndReturnError:nil];
  _haptics.playsHapticsOnly = YES;
  _haptics.autoShutdownEnabled = YES;
  [_haptics startAndReturnError:nil];
  [[_haptics createPlayerWithPattern:[[CHHapticPattern alloc] initWithEvents:events parameters:@[] error:nil] error:nil] startAtTime:CHHapticTimeImmediate error:nil];
}
#endif
@end

// ---- network

@interface LNNetwork : LNModule
@end

@implementation LNNetwork {
  nw_path_monitor_t _monitor;
}
LN_MODULE
+ (NSString*)area { return @"network"; }

- (id)callSync:(NSString*)name args:(NSArray*)args { // watch, called once
  __block NSString* now = @"unknown";
  dispatch_semaphore_t first = dispatch_semaphore_create(0);
  _monitor = nw_path_monitor_create();
  nw_path_monitor_set_queue(_monitor, dispatch_queue_create("lupine.network", DISPATCH_QUEUE_SERIAL));
  nw_path_monitor_set_update_handler(_monitor, ^(nw_path_t path) {
    NSString* kind = nw_path_get_status(path) != nw_path_status_satisfied ? @"none"
        : nw_path_uses_interface_type(path, nw_interface_type_wifi) ? @"wifi"
        : nw_path_uses_interface_type(path, nw_interface_type_cellular) ? @"cellular"
        : nw_path_uses_interface_type(path, nw_interface_type_wired) ? @"ethernet" : @"unknown";
    now = kind;
    dispatch_semaphore_signal(first);
    dispatch_async(dispatch_get_main_queue(), ^{ [self.host emit:@"network" payload:kind]; });
  });
  nw_path_monitor_start(_monitor);
  // it comes at once
  dispatch_semaphore_wait(first, dispatch_time(DISPATCH_TIME_NOW, 200 * NSEC_PER_MSEC));
  return now;
}
@end

// ---- secure: the keychain

@interface LNSecure : LNModule
@end

@implementation LNSecure
LN_MODULE
+ (NSString*)area { return @"secure"; }

- (BOOL)call:(NSString*)name args:(NSArray*)args done:(LNDone)done {
  NSMutableDictionary* item = [@{(id)kSecClass : (id)kSecClassGenericPassword, (id)kSecAttrService : NSBundle.mainBundle.bundleIdentifier ?: @"lupine", (id)kSecAttrAccount : LNText(args, 0)} mutableCopy];
  NSString* text = LNText(args, 1);
  done = onMain(done);
  // the system may ask the user (macOS)
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    OSStatus status;
    NSString* value = nil;
    if ([name isEqualToString:@"get"]) {
      item[(id)kSecReturnData] = @YES;
      CFTypeRef data = nullptr;
      status = SecItemCopyMatching((__bridge CFDictionaryRef)item, &data);
      if (data) value = [[NSString alloc] initWithData:CFBridgingRelease(data) encoding:NSUTF8StringEncoding];
    } else {
      status = SecItemDelete((__bridge CFDictionaryRef)item);
      if ([name isEqualToString:@"set"]) {
        item[(id)kSecValueData] = [text dataUsingEncoding:NSUTF8StringEncoding];
        item[(id)kSecAttrAccessible] = (id)kSecAttrAccessibleAfterFirstUnlock;
        status = SecItemAdd((__bridge CFDictionaryRef)item, nullptr);
      }
    }
    if (status == errSecSuccess || status == errSecItemNotFound) done(value, nil);
    else done(nil, CFBridgingRelease(SecCopyErrorMessageString(status, nullptr)) ?: @(status).stringValue);
  });
  return YES;
}
@end

// ---- biometrics

@interface LNBiometrics : LNModule
@end

@implementation LNBiometrics
LN_MODULE
+ (NSString*)area { return @"biometrics"; }

- (BOOL)call:(NSString*)name args:(NSArray*)args done:(LNDone)done {
  LAContext* context = [LAContext new];
  NSError* error = nil;
  const BOOL can = [context canEvaluatePolicy:LAPolicyDeviceOwnerAuthenticationWithBiometrics error:&error];
  if ([name isEqualToString:@"available"]) {
    done(!can ? @"none" : context.biometryType == LABiometryTypeFaceID ? @"face" : context.biometryType == LABiometryTypeTouchID ? @"fingerprint" : @"other", nil);
  } else if (!can) {
    done(nil, error.localizedDescription ?: @"not available");
  } else if (context.biometryType == LABiometryTypeFaceID && ![NSBundle.mainBundle objectForInfoDictionaryKey:@"NSFaceIDUsageDescription"]) {
    done(nil, @"'biometrics' is missing in lupineNative.permissions"); // iOS would end the app
  } else {
    context.localizedFallbackTitle = @"";
    done = onMain(done);
    [context evaluatePolicy:LAPolicyDeviceOwnerAuthenticationWithBiometrics localizedReason:LNText(args, 0) reply:^(BOOL ok, NSError* e) {
      [context invalidate]; // and it has to live until here
      const BOOL no = e.code == LAErrorUserCancel || e.code == LAErrorSystemCancel || e.code == LAErrorAppCancel || e.code == LAErrorUserFallback || e.code == LAErrorAuthenticationFailed;
      done(@(ok), ok || no ? nil : e.localizedDescription);
    }];
  }
  return YES;
}
@end

// ---- speech

@interface LNSpeech : LNModule <AVSpeechSynthesizerDelegate>
@end

@implementation LNSpeech {
  AVSpeechSynthesizer* _voice;
  NSMapTable<AVSpeechUtterance*, LNDone>* _waiting;
}
LN_MODULE
+ (NSString*)area { return @"speech"; }

- (BOOL)call:(NSString*)name args:(NSArray*)args done:(LNDone)done { // speak: number, text, language, rate, pitch, volume
  if (!_voice) {
    _voice = [AVSpeechSynthesizer new];
    _voice.delegate = self;
    _waiting = [NSMapTable strongToStrongObjectsMapTable];
  }
  AVSpeechUtterance* u = [AVSpeechUtterance speechUtteranceWithString:LNText(args, 1)];
  if (LNText(args, 2).length) u.voice = [AVSpeechSynthesisVoice voiceWithLanguage:LNText(args, 2)];
  u.rate = MIN(AVSpeechUtteranceMaximumSpeechRate, AVSpeechUtteranceDefaultSpeechRate * [args[3] floatValue]);
  u.pitchMultiplier = MAX(0.5f, MIN(2.0f, [args[4] floatValue]));
  u.volume = [args[5] floatValue];
  [_waiting setObject:done forKey:u];
  [_voice speakUtterance:u];
  return YES;
}

- (id)callSync:(NSString*)name args:(NSArray*)args { // stop
  [_voice stopSpeakingAtBoundary:AVSpeechBoundaryImmediate];
  // those that haven't started get no event
  for (AVSpeechUtterance* u in _waiting.keyEnumerator.allObjects) [self ended:u];
  return nil;
}

- (void)ended:(AVSpeechUtterance*)u {
  dispatch_async(dispatch_get_main_queue(), ^{
    LNDone done = [self->_waiting objectForKey:u];
    [self->_waiting removeObjectForKey:u];
    if (done) done(nil, nil);
  });
}
- (void)speechSynthesizer:(AVSpeechSynthesizer*)s didFinishSpeechUtterance:(AVSpeechUtterance*)u { [self ended:u]; }
- (void)speechSynthesizer:(AVSpeechSynthesizer*)s didCancelSpeechUtterance:(AVSpeechUtterance*)u { [self ended:u]; }
@end

// ---- motion

#if !TARGET_OS_OSX
@interface LNMotion : LNModule
@end

@implementation LNMotion {
  CMMotionManager* _manager;
}
LN_MODULE
+ (NSString*)area { return @"motion"; }

- (BOOL)call:(NSString*)name args:(NSArray*)args done:(LNDone)done {
  if (!_manager) _manager = [CMMotionManager new];
  if ([name isEqualToString:@"stop"]) return [_manager stopDeviceMotionUpdates], done(nil, nil), YES;
  if (!_manager.deviceMotionAvailable) return done(nil, @"no motion sensors"), YES;
  _manager.deviceMotionUpdateInterval = [args[0] doubleValue] / 1000;
  [_manager startDeviceMotionUpdatesToQueue:NSOperationQueue.mainQueue withHandler:^(CMDeviceMotion* m, NSError*) {
    if (!m) return;
    // Core Motion measures in g and the other way round: -1 on a table
    const double g = -9.80665, d = 180 / M_PI;
    const CMAcceleration a = m.userAcceleration, e = m.gravity;
    const CMRotationRate r = m.rotationRate;
    const CMRotationMatrix t = m.attitude.rotationMatrix; // from the earth to the device
    [self.host emit:@"motion" payload:[NSString stringWithFormat:@"%g,%g,%g,%g,%g,%g,%g,%g,%g,%g,%g,%g,%g,%g,%g,%g,%g,%g", a.x * g, a.y * g, a.z * g, (a.x + e.x) * g, (a.y + e.y) * g, (a.z + e.z) * g,
                                                                 r.x * d, r.y * d, r.z * d, t.m11, t.m21, t.m31, t.m12, t.m22, t.m32, t.m13, t.m23, t.m33]];
  }];
  done(nil, nil);
  return YES;
}
@end
#endif
