#import <GoogleMobileAds/GoogleMobileAds.h>
#import <UserMessagingPlatform/UserMessagingPlatform.h>
#import <apple/module.h>

typedef void (^LNAnswer)(id value, NSString* error);

// tells when the ad is closed
@interface LNAdDelegate : NSObject <GADFullScreenContentDelegate>
@property(nonatomic, copy) void (^closed)(NSString* error);
@end
@implementation LNAdDelegate
- (void)adDidDismissFullScreenContent:(id<GADFullScreenPresentingAd>)ad { self.closed(nil); }
- (void)ad:(id<GADFullScreenPresentingAd>)ad didFailToPresentFullScreenContentWithError:(NSError*)error { self.closed(error.localizedDescription); }
@end

@interface LNBanner : UIView <LNModuleView, GADBannerViewDelegate>
@property(nonatomic, copy) void (^emit)(NSString* event, id payload);
@property(nonatomic, weak) id<LNModuleHost> host;
@end
@implementation LNBanner {
  GADBannerView* _banner;
  NSString* _unit;
}
- (void)setProp:(NSString*)name value:(id)value {
  if (![name isEqualToString:@"unitId"] || _unit) return;
  _unit = value;
  [self start];
}
- (void)layoutSubviews {
  [super layoutSubviews];
  [self start];
  _banner.frame = CGRectMake((self.bounds.size.width - _banner.bounds.size.width) / 2, 0, _banner.bounds.size.width, _banner.bounds.size.height);
}
- (void)start {
  if (_banner || !_unit.length || self.bounds.size.width <= 0) return;
  _banner = [[GADBannerView alloc] initWithAdSize:GADCurrentOrientationAnchoredAdaptiveBannerAdSizeWithWidth(self.bounds.size.width)];
  _banner.adUnitID = _unit;
  _banner.rootViewController = self.host.controller;
  _banner.delegate = self;
  [self addSubview:_banner];
  [_banner loadRequest:[GADRequest request]];
}
- (void)bannerViewDidReceiveAd:(GADBannerView*)banner {
  self.emit(@"load", [NSString stringWithFormat:@"%g,%g", banner.adSize.size.width, banner.adSize.size.height]);
}
- (void)bannerView:(GADBannerView*)banner didFailToReceiveAdWithError:(NSError*)error { self.emit(@"error", error.localizedDescription); }
@end

@interface LNAdMob : LNModule
@end

@implementation LNAdMob {
  NSMutableDictionary<NSString*, id>* _ads; // kind + unit
  LNAdDelegate* _delegate;                  // of the ad on the screen
}
LN_MODULE
+ (NSString*)area { return @"admob"; }
+ (NSArray<NSString*>*)viewTypes { return @[ @"admob.banner" ]; }

- (UIView<LNModuleView>*)viewOfType:(NSString*)type emit:(void (^)(NSString*, id))emit {
  LNBanner* banner = [LNBanner new];
  banner.emit = emit;
  banner.host = self.host;
  return banner;
}

- (BOOL)call:(NSString*)name args:(NSArray*)args done:(LNAnswer)done {
  NSString *kind = LNText(args, 0), *unit = LNText(args, 1);
  if ([name isEqualToString:@"initialize"]) {
    [GADMobileAds.sharedInstance startWithCompletionHandler:^(GADInitializationStatus*) { done(nil, nil); }];
  } else if ([name isEqualToString:@"consent"]) {
    [self consent:done];
  } else if ([name isEqualToString:@"load"]) {
    // (kind: interstitial | rewarded, unit)
    [self load:kind unit:unit done:^(NSString* error) { done(nil, error); }];
  } else if ([name isEqualToString:@"show"]) {
    if (_ads[[kind stringByAppendingString:unit]]) [self show:kind unit:unit done:done];
    else [self load:kind unit:unit done:^(NSString* error) { error ? done(nil, error) : [self show:kind unit:unit done:done]; }];
  } else {
    return NO;
  }
  return YES;
}

- (void)load:(NSString*)kind unit:(NSString*)unit done:(void (^)(NSString*))done {
  void (^loaded)(id, NSError*) = ^(id ad, NSError* error) {
    if (!self->_ads) self->_ads = [NSMutableDictionary dictionary];
    self->_ads[[kind stringByAppendingString:unit]] = ad;
    done(ad ? nil : error.localizedDescription ?: @"no ad");
  };
  if ([kind isEqualToString:@"rewarded"]) [GADRewardedAd loadWithAdUnitID:unit request:[GADRequest request] completionHandler:loaded];
  else [GADInterstitialAd loadWithAdUnitID:unit request:[GADRequest request] completionHandler:loaded];
}

// answers when it is closed: "type,amount" of the reward, or ""
- (void)show:(NSString*)kind unit:(NSString*)unit done:(LNAnswer)done {
  NSString* key = [kind stringByAppendingString:unit];
  id ad = _ads[key];
  [_ads removeObjectForKey:key];
  __block NSString* reward = @"";
  _delegate = [LNAdDelegate new];
  _delegate.closed = ^(NSString* error) { done(reward, error); };
  if ([kind isEqualToString:@"rewarded"]) {
    GADRewardedAd* r = ad;
    r.fullScreenContentDelegate = _delegate;
    [r presentFromRootViewController:self.host.controller userDidEarnRewardHandler:^{ reward = [NSString stringWithFormat:@"%@,%@", r.adReward.type, r.adReward.amount]; }];
  } else {
    GADInterstitialAd* i = ad;
    i.fullScreenContentDelegate = _delegate;
    [i presentFromRootViewController:self.host.controller];
  }
}

- (void)consent:(LNAnswer)done {
  UMPConsentInformation* info = UMPConsentInformation.sharedInstance;
  [info requestConsentInfoUpdateWithParameters:[UMPRequestParameters new] completionHandler:^(NSError* error) {
    if (error) return done(nil, error.localizedDescription);
    [UMPConsentForm loadAndPresentIfRequiredFromViewController:self.host.controller completionHandler:^(NSError*) {
      switch (info.consentStatus) {
        case UMPConsentStatusObtained: return done(@"obtained", nil);
        case UMPConsentStatusNotRequired: return done(@"notRequired", nil);
        case UMPConsentStatusRequired: return done(@"required", nil);
        default: done(@"unknown", nil);
      }
    }];
  }];
}
@end
