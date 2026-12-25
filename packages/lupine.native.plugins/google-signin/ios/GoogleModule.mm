#import <AuthenticationServices/AuthenticationServices.h>
#import <CommonCrypto/CommonDigest.h>
#import <apple/module.h>

// OAuth with PKCE in the browser sheet of the system: no SDK is needed.
@interface LNGoogle : LNModule <ASWebAuthenticationPresentationContextProviding>
@end

static NSString* base64url(NSData* d) {
  NSString* s = [d base64EncodedStringWithOptions:0];
  return [[[s stringByReplacingOccurrencesOfString:@"+" withString:@"-"] stringByReplacingOccurrencesOfString:@"/" withString:@"_"] stringByReplacingOccurrencesOfString:@"=" withString:@""];
}

@implementation LNGoogle {
  ASWebAuthenticationSession* _session;
}
LN_MODULE
+ (NSString*)area { return @"google"; }

- (ASPresentationAnchor)presentationAnchorForWebAuthenticationSession:(ASWebAuthenticationSession*)session {
#if TARGET_OS_OSX
  return self.host.controller;
#else
  return self.host.controller.view.window;
#endif
}

// signIn(web client id, iOS client id, nonce) -> id token
- (BOOL)call:(NSString*)name args:(NSArray*)args done:(void (^)(id, NSString*))done {
  if ([name isEqualToString:@"signOut"]) return done(nil, nil), YES; // the browser keeps its own session
  // browser(url, scheme) -> the url with that scheme
  if ([name isEqualToString:@"browser"]) {
    _session = [[ASWebAuthenticationSession alloc] initWithURL:[NSURL URLWithString:LNText(args, 0)] callbackURLScheme:LNText(args, 1) completionHandler:^(NSURL* back, NSError* error) {
      back ? done(back.absoluteString, nil) : done(nil, error.code == ASWebAuthenticationSessionErrorCodeCanceledLogin ? @"cancelled" : error.localizedDescription);
    }];
    _session.presentationContextProvider = self;
    if (!_session.start) done(nil, @"cannot open the sign-in page");
    return YES;
  }
  if (![name isEqualToString:@"signIn"]) return NO;
  NSString *audience = LNText(args, 0), *client = LNText(args, 1);
  NSString* scheme = [[client componentsSeparatedByString:@"."].reverseObjectEnumerator.allObjects componentsJoinedByString:@"."];
  NSString* redirect = [scheme stringByAppendingString:@":/oauth2redirect"];
  uint8_t random[32], digest[CC_SHA256_DIGEST_LENGTH];
  arc4random_buf(random, sizeof random);
  NSString* verifier = base64url([NSData dataWithBytes:random length:sizeof random]);
  CC_SHA256(verifier.UTF8String, (CC_LONG)verifier.length, digest);
  NSURLComponents* url = [NSURLComponents componentsWithString:@"https://accounts.google.com/o/oauth2/v2/auth"];
  NSMutableArray* items = [NSMutableArray array];
  NSDictionary* query = @{@"client_id" : client, @"redirect_uri" : redirect, @"response_type" : @"code", @"scope" : @"openid email profile", @"code_challenge" : base64url([NSData dataWithBytes:digest length:sizeof digest]), @"code_challenge_method" : @"S256", @"audience" : audience, @"nonce" : LNText(args, 2) ?: @""};
  for (NSString* key in query)
    if ([query[key] length]) [items addObject:[NSURLQueryItem queryItemWithName:key value:query[key]]];
  url.queryItems = items;
  _session = [[ASWebAuthenticationSession alloc] initWithURL:url.URL callbackURLScheme:scheme completionHandler:^(NSURL* back, NSError* error) {
    if (!back) return done(nil, error.code == ASWebAuthenticationSessionErrorCodeCanceledLogin ? @"cancelled" : error.localizedDescription);
    NSString* code = nil;
    for (NSURLQueryItem* item in [NSURLComponents componentsWithURL:back resolvingAgainstBaseURL:NO].queryItems)
      if ([item.name isEqualToString:@"code"]) code = item.value;
    if (!code) return done(nil, @"no code");
    NSMutableURLRequest* request = [NSMutableURLRequest requestWithURL:[NSURL URLWithString:@"https://oauth2.googleapis.com/token"]];
    request.HTTPMethod = @"POST";
    NSURLComponents* form = [NSURLComponents new];
    form.queryItems = @[
      [NSURLQueryItem queryItemWithName:@"client_id" value:client], [NSURLQueryItem queryItemWithName:@"code" value:code], [NSURLQueryItem queryItemWithName:@"code_verifier" value:verifier],
      [NSURLQueryItem queryItemWithName:@"grant_type" value:@"authorization_code"], [NSURLQueryItem queryItemWithName:@"redirect_uri" value:redirect]
    ];
    request.HTTPBody = [form.percentEncodedQuery dataUsingEncoding:NSUTF8StringEncoding];
    [[NSURLSession.sharedSession dataTaskWithRequest:request completionHandler:^(NSData* data, NSURLResponse*, NSError* failed) {
      NSDictionary* answer = data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:nil] : nil;
      NSString* token = [answer isKindOfClass:NSDictionary.class] ? answer[@"id_token"] : nil;
      dispatch_async(dispatch_get_main_queue(), ^{ token ? done(token, nil) : done(nil, failed.localizedDescription ?: answer[@"error_description"] ?: @"no token"); });
    }] resume];
  }];
  _session.presentationContextProvider = self;
  if (!_session.start) done(nil, @"cannot open the sign-in page");
  return YES;
}
@end
