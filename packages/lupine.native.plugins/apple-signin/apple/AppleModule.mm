#import <AuthenticationServices/AuthenticationServices.h>
#import <CommonCrypto/CommonDigest.h>
#import <apple/module.h>

typedef void (^LNAnswer)(id value, NSString* error);

@interface LNAppleButton : LNPlatformView <LNModuleView>
@property(nonatomic, copy) void (^emit)(NSString* event, id payload);
@end
@implementation LNAppleButton {
  ASAuthorizationAppleIDButton* _button;
  NSString* _look;
  CGFloat _radius;
}
// its look can't be changed later
- (void)setProp:(NSString*)name value:(id)value {
  if ([name isEqualToString:@"look"]) _look = value;
  else if ([name isEqualToString:@"radius"]) _radius = [value doubleValue];
  else return;
  [_button removeFromSuperview];
  _button = [ASAuthorizationAppleIDButton buttonWithType:ASAuthorizationAppleIDButtonTypeSignIn
                                                   style:[_look isEqualToString:@"white"] ? ASAuthorizationAppleIDButtonStyleWhite : [_look isEqualToString:@"outline"] ? ASAuthorizationAppleIDButtonStyleWhiteOutline : ASAuthorizationAppleIDButtonStyleBlack];
  _button.cornerRadius = _radius;
  _button.frame = self.bounds;
#if TARGET_OS_OSX
  _button.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
  _button.target = self;
  _button.action = @selector(tapped);
#else
  _button.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
  [_button addTarget:self action:@selector(tapped) forControlEvents:UIControlEventTouchUpInside];
#endif
  [self addSubview:_button];
}
- (void)tapped { self.emit(@"tap", nil); }
@end

@interface LNApple : LNModule <ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding>
@end

@implementation LNApple {
  LNAnswer _done;
  NSString* _nonce;
}
LN_MODULE
+ (NSString*)area { return @"apple"; }
+ (NSArray<NSString*>*)viewTypes { return @[ @"apple.button" ]; }

- (LNPlatformView<LNModuleView>*)viewOfType:(NSString*)type emit:(void (^)(NSString*, id))emit {
  LNAppleButton* button = [LNAppleButton new];
  button.emit = emit;
  return button;
}

static NSString* hex(const uint8_t* bytes, int count) {
  NSMutableString* text = [NSMutableString string];
  for (int i = 0; i < count; i++) [text appendFormat:@"%02x", bytes[i]];
  return text;
}

- (BOOL)call:(NSString*)name args:(NSArray*)args done:(LNAnswer)done {
  if (![name isEqualToString:@"signIn"]) return NO;
  if (_done) return done(nil, @"already open"), YES;
  uint8_t random[16], digest[CC_SHA256_DIGEST_LENGTH];
  arc4random_buf(random, sizeof random);
  NSString* given = LNText(args, 0);
  _nonce = given.length ? given : hex(random, sizeof random);
  CC_SHA256(_nonce.UTF8String, (CC_LONG)_nonce.length, digest);
  ASAuthorizationAppleIDRequest* request = [[ASAuthorizationAppleIDProvider new] createRequest];
  request.requestedScopes = @[ ASAuthorizationScopeFullName, ASAuthorizationScopeEmail ];
  request.nonce = hex(digest, sizeof digest);
  _done = done;
  ASAuthorizationController* controller = [[ASAuthorizationController alloc] initWithAuthorizationRequests:@[ request ]];
  controller.delegate = self;
  controller.presentationContextProvider = self;
  [controller performRequests];
  return YES;
}

- (ASPresentationAnchor)presentationAnchorForAuthorizationController:(ASAuthorizationController*)controller {
#if TARGET_OS_OSX
  return self.host.controller;
#else
  return self.host.controller.view.window;
#endif
}

- (void)end:(NSString*)value error:(NSString*)error {
  LNAnswer done = _done;
  _done = nil;
  if (done) done(value, error);
}
- (void)authorizationController:(ASAuthorizationController*)controller didCompleteWithAuthorization:(ASAuthorization*)authorization {
  ASAuthorizationAppleIDCredential* c = authorization.credential;
  if (![c isKindOfClass:ASAuthorizationAppleIDCredential.class] || !c.identityToken) return [self end:nil error:@"no token"];
  NSString* (^text)(NSData*) = ^(NSData* d) { return d ? [[NSString alloc] initWithData:d encoding:NSUTF8StringEncoding] : @""; };
  NSDictionary* answer = @{
    @"token" : text(c.identityToken), @"code" : text(c.authorizationCode), @"nonce" : _nonce, @"user" : c.user, @"email" : c.email ?: @"",
    @"name" : c.fullName ? [NSPersonNameComponentsFormatter localizedStringFromPersonNameComponents:c.fullName style:NSPersonNameComponentsFormatterStyleDefault options:0] : @""
  };
  [self end:text([NSJSONSerialization dataWithJSONObject:answer options:0 error:nil]) error:nil];
}
- (void)authorizationController:(ASAuthorizationController*)controller didCompleteWithError:(NSError*)error {
  [self end:nil error:error.code == ASAuthorizationErrorCanceled ? @"cancelled" : error.localizedDescription];
}
@end
