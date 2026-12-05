#import <WechatOpenSDK/WXApi.h>
#import <WechatOpenSDK/WXApiObject.h>
#import <apple/module.h>

typedef void (^LNAnswer)(id value, NSString* error);

// Answers are JSON: { errCode, errStr, code?, state? }.
@interface LNWechat : LNModule <WXApiDelegate>
@end

@implementation LNWechat {
  NSMutableDictionary<NSString*, LNAnswer>* _waiting;
}
LN_MODULE
+ (NSString*)area { return @"wechat"; }

static NSString* json(NSDictionary* d) { return [[NSString alloc] initWithData:[NSJSONSerialization dataWithJSONObject:d options:0 error:nil] encoding:NSUTF8StringEncoding]; }

- (void)send:(BaseReq*)request kind:(NSString*)kind done:(LNAnswer)done {
  if (!_waiting) _waiting = [NSMutableDictionary dictionary];
  // an older request of this kind will not be answered any more
  if (LNAnswer old = _waiting[kind]) old(json(@{@"errCode" : @(WXErrCodeUserCancel), @"errStr" : @"superseded"}), nil);
  _waiting[kind] = done;
  [WXApi sendReq:request completion:^(BOOL ok) {
    if (ok || self->_waiting[kind] != done) return;
    [self->_waiting removeObjectForKey:kind];
    done(nil, @"WeChat did not accept the request");
  }];
}

- (BOOL)call:(NSString*)name args:(NSArray*)args done:(LNAnswer)done {
  if ([name isEqualToString:@"register"]) {
    done(@([WXApi registerApp:LNText(args, 0) universalLink:LNText(args, 1)]), nil);
  } else if ([name isEqualToString:@"isInstalled"]) {
    done(@(WXApi.isWXAppInstalled), nil);
  } else if ([name isEqualToString:@"login"]) {
    SendAuthReq* r = [SendAuthReq new];
    r.scope = LNText(args, 0);
    r.state = LNText(args, 1);
    [self send:r kind:@"auth" done:done];
  } else if ([name isEqualToString:@"pay"]) {
    NSDictionary* p = [NSJSONSerialization JSONObjectWithData:[LNText(args, 0) dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nil];
    PayReq* r = [PayReq new];
    r.partnerId = p[@"partnerid"] ?: @"";
    r.prepayId = p[@"prepayid"] ?: @"";
    r.nonceStr = p[@"noncestr"] ?: @"";
    r.timeStamp = (UInt32)[p[@"timestamp"] longLongValue];
    r.package = p[@"package"] ?: @"Sign=WXPay";
    r.sign = p[@"sign"] ?: @"";
    [self send:r kind:@"pay" done:done];
  } else if ([name isEqualToString:@"shareWebpage"]) {
    // (url, title, description, thumb: bytes up to 32 KB or null, scene: 0 chat, 1 moments)
    WXWebpageObject* page = [WXWebpageObject object];
    page.webpageUrl = LNText(args, 0);
    WXMediaMessage* message = [WXMediaMessage message];
    NSString *title = LNText(args, 1), *text = LNText(args, 2);
    message.title = [title substringToIndex:MIN(title.length, 512u)];
    message.description = [text substringToIndex:MIN(text.length, 1024u)];
    message.mediaObject = page;
    NSData* thumb = LNArg(args, 3);
    if (thumb.length && thumb.length <= 32 * 1024) message.thumbData = thumb;
    SendMessageToWXReq* r = [SendMessageToWXReq new];
    r.bText = NO;
    r.message = message;
    r.scene = [LNArg(args, 4) intValue] == 1 ? WXSceneTimeline : WXSceneSession;
    [self send:r kind:@"share" done:done];
  } else if ([name isEqualToString:@"openCustomerService"]) {
    WXOpenCustomerServiceReq* r = [WXOpenCustomerServiceReq new];
    r.corpid = LNText(args, 0);
    r.url = LNText(args, 1);
    [WXApi sendReq:r completion:^(BOOL ok) { done(@(ok), nil); }];
  } else {
    return NO;
  }
  return YES;
}

- (void)onReq:(BaseReq*)request {}
- (void)onResp:(BaseResp*)r {
  NSMutableDictionary* d = [@{@"errCode" : @(r.errCode), @"errStr" : r.errStr ?: @""} mutableCopy];
  NSString* kind = @"share";
  if ([r isKindOfClass:SendAuthResp.class]) {
    kind = @"auth";
    d[@"code"] = ((SendAuthResp*)r).code ?: @"";
    d[@"state"] = ((SendAuthResp*)r).state ?: @"";
  } else if ([r isKindOfClass:PayResp.class]) {
    kind = @"pay";
  }
  LNAnswer done = _waiting[kind];
  [_waiting removeObjectForKey:kind];
  if (done) done(json(d), nil);
}

- (BOOL)openURL:(NSURL*)url { return [WXApi handleOpenURL:url delegate:self]; }
- (BOOL)continueActivity:(NSUserActivity*)activity { return [WXApi handleOpenUniversalLink:activity delegate:self]; }
@end
