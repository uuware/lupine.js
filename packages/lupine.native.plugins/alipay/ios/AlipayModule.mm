#import <AlipaySDK/AlipaySDK.h>
#import <apple/module.h>

@interface LNAlipay : LNModule
@end

@implementation LNAlipay {
  void (^_waiting)(id, NSString*);
}
LN_MODULE
+ (NSString*)area { return @"alipay"; }

- (void)finish:(NSDictionary*)result {
  void (^done)(id, NSString*) = _waiting;
  _waiting = nil;
  if (!done) return;
  NSMutableDictionary* d = [NSMutableDictionary dictionary];
  [result enumerateKeysAndObjectsUsingBlock:^(id key, id value, BOOL*) { d[[key description]] = [value description]; }];
  done([[NSString alloc] initWithData:[NSJSONSerialization dataWithJSONObject:d options:0 error:nil] encoding:NSUTF8StringEncoding], nil);
}

// pay(order, scheme) -> JSON { resultStatus, result, memo }
- (BOOL)call:(NSString*)name args:(NSArray*)args done:(void (^)(id, NSString*))done {
  if (![name isEqualToString:@"pay"]) return NO;
  [self finish:@{@"resultStatus" : @"6001", @"memo" : @"superseded"}];
  _waiting = done;
  [AlipaySDK.defaultService payOrder:LNText(args, 0) fromScheme:LNText(args, 1) callback:^(NSDictionary* result) { [self finish:result]; }];
  return YES;
}

// back from the Alipay app
- (BOOL)openURL:(NSURL*)url {
  if (![url.host isEqualToString:@"safepay"]) return NO;
  [AlipaySDK.defaultService processOrderWithPaymentResult:url standbyCallback:^(NSDictionary* result) { [self finish:result]; }];
  return YES;
}
@end
