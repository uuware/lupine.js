@import RevenueCat;
#import <apple/module.h>

typedef void (^LNAnswer)(id value, NSString* error);

// Answers are JSON, see src/index.ts.
@interface LNPurchases : LNModule
@end

static NSString* text(id o) { return [[NSString alloc] initWithData:[NSJSONSerialization dataWithJSONObject:o options:0 error:nil] encoding:NSUTF8StringEncoding]; }

static NSDictionary* ofProduct(RCStoreProduct* p) {
  return @{@"id" : p.productIdentifier, @"title" : p.localizedTitle, @"description" : p.localizedDescription, @"price" : p.price, @"priceText" : p.localizedPriceString, @"currency" : p.currencyCode ?: @""};
}

static NSDictionary* ofCustomer(RCCustomerInfo* i) {
  NSMutableArray* transactions = [NSMutableArray array];
  for (RCNonSubscriptionTransaction* t in i.nonSubscriptions) [transactions addObject:@{@"productId" : t.productIdentifier, @"transactionId" : t.transactionIdentifier}];
  return @{@"user" : i.originalAppUserId, @"subscriptions" : i.activeSubscriptions.allObjects, @"entitlements" : i.entitlements.active.allKeys, @"transactions" : transactions};
}

@implementation LNPurchases {
  RCOfferings* _offerings;
}
LN_MODULE
+ (NSString*)area { return @"purchases"; }

- (void)products:(NSArray*)ids done:(void (^)(NSArray<RCStoreProduct*>*))done { [RCPurchases.sharedPurchases getProductsWithIdentifiers:ids completion:done]; }

- (BOOL)call:(NSString*)name args:(NSArray*)args done:(LNAnswer)done {
  void (^customer)(RCCustomerInfo*, NSError*) = ^(RCCustomerInfo* info, NSError* error) { info ? done(text(ofCustomer(info)), nil) : done(nil, error.localizedDescription ?: @"failed"); };
  void (^bought)(RCStoreTransaction*, RCCustomerInfo*, NSError*, BOOL) = ^(RCStoreTransaction* t, RCCustomerInfo* info, NSError* error, BOOL cancelled) {
    if (cancelled) return done(nil, @"cancelled");
    if (error) return done(nil, error.localizedDescription);
    done(text(@{@"productId" : t.productIdentifier ?: @"", @"transactionId" : t.transactionIdentifier ?: @"", @"customer" : ofCustomer(info)}), nil);
  };
  if (![name isEqualToString:@"configure"] && !RCPurchases.isConfigured) {
    done(nil, @"Purchases.configure comes first");
  } else if ([name isEqualToString:@"configure"]) {
    // (key, user, debug)
    RCPurchases.logLevel = [LNArg(args, 2) boolValue] ? RCLogLevelDebug : RCLogLevelWarn;
    NSString* user = LNText(args, 1);
    if (user.length) [RCPurchases configureWithAPIKey:LNText(args, 0) appUserID:user];
    else [RCPurchases configureWithAPIKey:LNText(args, 0)];
    done(nil, nil);
  } else if ([name isEqualToString:@"logIn"]) {
    [RCPurchases.sharedPurchases logIn:LNText(args, 0) completion:^(RCCustomerInfo* info, BOOL created, NSError* error) { customer(info, error); }];
  } else if ([name isEqualToString:@"logOut"]) {
    [RCPurchases.sharedPurchases logOutWithCompletion:customer];
  } else if ([name isEqualToString:@"products"]) {
    [self products:[LNText(args, 0) componentsSeparatedByString:@","] done:^(NSArray<RCStoreProduct*>* list) {
      NSMutableArray* out = [NSMutableArray array];
      for (RCStoreProduct* p in list) [out addObject:ofProduct(p)];
      done(text(out), nil);
    }];
  } else if ([name isEqualToString:@"purchase"]) {
    [self products:@[ LNText(args, 0) ] done:^(NSArray<RCStoreProduct*>* list) {
      if (!list.count) return done(nil, [@"no such product: " stringByAppendingString:LNText(args, 0)]);
      [RCPurchases.sharedPurchases purchaseProduct:list.firstObject withCompletion:bought];
    }];
  } else if ([name isEqualToString:@"offerings"]) {
    [RCPurchases.sharedPurchases getOfferingsWithCompletion:^(RCOfferings* offerings, NSError* error) {
      if (!offerings) return done(nil, error.localizedDescription ?: @"failed");
      self->_offerings = offerings;
      NSMutableArray* all = [NSMutableArray array];
      for (RCOffering* o in offerings.all.allValues) {
        NSMutableArray* packages = [NSMutableArray array];
        for (RCPackage* p in o.availablePackages) [packages addObject:@{@"id" : p.identifier, @"type" : [RCPackage stringFrom:p.packageType] ?: @"", @"product" : ofProduct(p.storeProduct)}];
        [all addObject:@{@"id" : o.identifier, @"packages" : packages}];
      }
      done(text(@{@"current" : offerings.current.identifier ?: @"", @"all" : all}), nil);
    }];
  } else if ([name isEqualToString:@"purchasePackage"]) {
    // (offering, package)
    RCPackage* package = [[_offerings offeringWithIdentifier:LNText(args, 0)] packageWithIdentifier:LNText(args, 1)];
    if (package) [RCPurchases.sharedPurchases purchasePackage:package withCompletion:bought];
    else done(nil, @"no such package");
  } else if ([name isEqualToString:@"customerInfo"]) {
    [RCPurchases.sharedPurchases getCustomerInfoWithCompletion:customer];
  } else if ([name isEqualToString:@"restore"]) {
    [RCPurchases.sharedPurchases restorePurchasesWithCompletion:customer];
  } else {
    return NO;
  }
  return YES;
}
@end
