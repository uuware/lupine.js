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

@interface LNUtterance : AVSpeechUtterance
@property(nonatomic) double number;
@property(nonatomic, copy) LNDone done;
@end
@implementation LNUtterance
@end

@interface LNSpeech : LNModule <AVSpeechSynthesizerDelegate>
@end

@implementation LNSpeech {
  AVSpeechSynthesizer* _voice;
  NSMutableArray<LNUtterance*>* _waiting; // spoken now and those behind it
  BOOL _held;                             // paused while nothing was spoken: what comes waits
}
LN_MODULE
+ (NSString*)area { return @"speech"; }

// how many times as fast (measured with the voices of the system) -> the rate of an utterance
static float rateOf(float speed) {
  static const float points[][2] = {{0.5f, 0}, {0.59f, 0.1f}, {0.72f, 0.2f}, {0.78f, 0.28f}, {0.91f, 0.42f}, {1, 0.5f}, {1.29f, 0.55f}, {1.59f, 0.6f}, {1.83f, 0.65f}, {2.11f, 0.7f}, {2.8f, 0.8f}, {3.5f, 0.9f}, {4.04f, 1}};
  const int n = sizeof points / sizeof *points;
  if (speed <= points[0][0]) return points[0][1];
  for (int i = 1; i < n; i++)
    if (speed <= points[i][0]) return points[i - 1][1] + (points[i][1] - points[i - 1][1]) * (speed - points[i - 1][0]) / (points[i][0] - points[i - 1][0]);
  return 1;
}

- (BOOL)call:(NSString*)name args:(NSArray*)args done:(LNDone)done {
  if ([name isEqualToString:@"voices"]) {
    done = onMain(done);
    // the first time it asks another process
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{ done([LNSpeech voices], nil); });
    return YES;
  }
  if (![name isEqualToString:@"speak"]) return NO;
  if (!_voice) {
    _voice = [AVSpeechSynthesizer new];
    _voice.delegate = self;
  }
  if (!_waiting) _waiting = [NSMutableArray array];
  // number, text, language, rate, pitch, volume, voice
  LNUtterance* u = [[LNUtterance alloc] initWithString:LNText(args, 1)];
  if (LNText(args, 6).length) u.voice = [AVSpeechSynthesisVoice voiceWithIdentifier:LNText(args, 6)];
  if (!u.voice && LNText(args, 2).length) u.voice = [AVSpeechSynthesisVoice voiceWithLanguage:LNText(args, 2)];
  u.rate = rateOf([args[3] floatValue]);
  u.pitchMultiplier = MAX(0.5f, MIN(2.0f, [args[4] floatValue]));
  u.volume = [args[5] floatValue];
  u.number = [args[0] doubleValue];
  u.done = done;
  [_waiting addObject:u];
  if (!_held) [_voice speakUtterance:u];
  return YES;
}

// "id \t name \t language \t quality \t 0", one in a line
+ (NSString*)voices {
  NSMutableArray* lines = [NSMutableArray array];
  for (AVSpeechSynthesisVoice* v in AVSpeechSynthesisVoice.speechVoices) {
    if (@available(iOS 17, macOS 14, *))
      if (v.voiceTraits & AVSpeechSynthesisVoiceTraitIsNoveltyVoice) continue;
    // premium is 3 (iOS 16); the small synthetic ones are at the end of a choice
    NSString* quality = v.quality == 3 ? @"best" : v.quality == AVSpeechSynthesisVoiceQualityEnhanced ? @"high" : [v.identifier containsString:@".eloquence."] || [v.identifier containsString:@".speech.synthesis."] ? @"low" : @"normal";
    [lines addObject:[@[ v.identifier, v.name, v.language, quality, @"0" ] componentsJoinedByString:@"\t"]];
  }
  return [lines componentsJoinedByString:@"\n"];
}

- (id)callSync:(NSString*)name args:(NSArray*)args {
  if ([name isEqualToString:@"pause"]) {
    if (!_held && ![_voice pauseSpeakingAtBoundary:AVSpeechBoundaryWord]) _held = !_voice.paused;
  } else if ([name isEqualToString:@"resume"]) {
    if (_held) {
      _held = NO;
      for (LNUtterance* u in _waiting) [_voice speakUtterance:u];
    } else [_voice continueSpeaking];
  } else if ([name isEqualToString:@"stop"]) {
    _held = NO;
    const BOOL paused = _voice.paused;
    [_voice stopSpeakingAtBoundary:AVSpeechBoundaryImmediate];
    if (paused) _voice = nil; // it would stay paused
    // those that haven't started get no event
    for (LNUtterance* u in [_waiting copy]) [self ended:u];
  } else return [super callSync:name args:args];
  return nil;
}

- (void)ended:(AVSpeechUtterance*)utterance {
  dispatch_async(dispatch_get_main_queue(), ^{
    LNUtterance* u = (LNUtterance*)utterance;
    LNDone done = u.done;
    u.done = nil;
    [self->_waiting removeObject:u];
    if (done) done(nil, nil);
  });
}
- (void)speechSynthesizer:(AVSpeechSynthesizer*)s didFinishSpeechUtterance:(AVSpeechUtterance*)u { [self ended:u]; }
- (void)speechSynthesizer:(AVSpeechSynthesizer*)s didCancelSpeechUtterance:(AVSpeechUtterance*)u { [self ended:u]; }
- (void)tell:(AVSpeechUtterance*)u what:(NSString*)text {
  dispatch_async(dispatch_get_main_queue(), ^{
    if (((LNUtterance*)u).done) [self.host emit:@"speech" payload:text];
  });
}
- (void)speechSynthesizer:(AVSpeechSynthesizer*)s didStartSpeechUtterance:(AVSpeechUtterance*)u { [self tell:u what:[NSString stringWithFormat:@"%.0f", ((LNUtterance*)u).number]]; }
- (void)speechSynthesizer:(AVSpeechSynthesizer*)s willSpeakRangeOfSpeechString:(NSRange)range utterance:(AVSpeechUtterance*)u {
  [self tell:u what:[NSString stringWithFormat:@"%.0f,%lu,%lu", ((LNUtterance*)u).number, (unsigned long)range.location, (unsigned long)NSMaxRange(range)]];
}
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
