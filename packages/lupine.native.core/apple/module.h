// The native part of a plugin on iOS and macOS: a class in a source file that is compiled into the app. It registers
// itself:
//   @implementation MyModule
//   LN_MODULE
//   + (NSString*)area { return @"my"; }   // native.call('my.hello', 1) -> -call:@"hello" args:@[ @1 ] ...
// Values are NSString, NSNumber, NSData or nil. Everything runs on the main thread.
#pragma once
#import <Foundation/Foundation.h>
#import <TargetConditionals.h>
#if TARGET_OS_OSX
#import <AppKit/AppKit.h>
#define LNPlatformView NSView
#define LNPlatformController NSWindow
#else
#import <UIKit/UIKit.h>
#define LNPlatformView UIView
#define LNPlatformController UIViewController
#endif

NS_ASSUME_NONNULL_BEGIN

@protocol LNModuleHost <NSObject>
// an event of the app: native.on(event, fn)
- (void)emit:(NSString*)event payload:(nullable id)payload;
// for dialogs: the view controller of the app, or its window
@property(nonatomic, readonly) LNPlatformController* controller;
// the file or the address behind src: asset:/x, a path, http(s)
- (nullable NSURL*)urlOf:(NSString*)src;
@end

// What -viewOfType: returns, also a UIView / NSView. Its children, frame, background and so on are up to the framework.
@protocol LNModuleView <NSObject>
- (void)setProp:(NSString*)name value:(nullable id)value;
@optional
- (void)listen:(NSString*)event;
- (void)command:(NSString*)name value:(nullable id)value;
- (void)removed;
@end

@interface LNModule : NSObject
@property(nonatomic, weak) id<LNModuleHost> host;
+ (NSString*)area;
// types for createElement-like use from JS: { type: 'my.view', props }
+ (NSArray<NSString*>*)viewTypes;
- (void)start; // the app has started
// NO: there is no such function
- (BOOL)call:(NSString*)name args:(NSArray*)args done:(void (^)(id _Nullable value, NSString* _Nullable error))done;
- (nullable id)callSync:(NSString*)name args:(NSArray*)args; // unknown: throw
- (LNPlatformView<LNModuleView>*)viewOfType:(NSString*)type emit:(void (^)(NSString* event, id _Nullable payload))emit;
// YES: the link was for this module
- (BOOL)openURL:(NSURL*)url;
- (BOOL)continueActivity:(NSUserActivity*)activity;
@end

// args[i], nil instead of NSNull or beyond the end
FOUNDATION_EXPORT id _Nullable LNArg(NSArray* args, NSUInteger i);
FOUNDATION_EXPORT NSString* LNText(NSArray* args, NSUInteger i);

FOUNDATION_EXPORT void LNRegisterModule(Class module);
#define LN_MODULE \
  +(void)load { LNRegisterModule(self); }

NS_ASSUME_NONNULL_END
