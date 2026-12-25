// Built-in module of iOS and macOS: notifications. See src/device.ts.
#import "module.h"

#import <UserNotifications/UserNotifications.h>

@interface LNNotifications : LNModule <UNUserNotificationCenterDelegate>
@end

@implementation LNNotifications
LN_MODULE
+ (NSString*)area { return @"notifications"; }

- (void)start {
  UNUserNotificationCenter* center = UNUserNotificationCenter.currentNotificationCenter;
  if (!center.delegate) center.delegate = self;
}

- (BOOL)call:(NSString*)name args:(NSArray*)args done:(void (^)(id, NSString*))done {
  UNUserNotificationCenter* center = UNUserNotificationCenter.currentNotificationCenter;
  void (^answer)(id, NSError*) = ^(id value, NSError* error) { dispatch_async(dispatch_get_main_queue(), ^{ done(value, error.localizedDescription); }); };
  if ([name isEqualToString:@"permission"]) {
    [center requestAuthorizationWithOptions:UNAuthorizationOptionAlert | UNAuthorizationOptionSound | UNAuthorizationOptionBadge completionHandler:^(BOOL granted, NSError*) { answer(granted ? @"granted" : @"denied", nil); }];
  } else if ([name isEqualToString:@"schedule"]) { // id, title, body, time, repeat, data
    UNMutableNotificationContent* content = [UNMutableNotificationContent new];
    content.title = LNText(args, 1);
    content.body = LNText(args, 2);
    content.sound = UNNotificationSound.defaultSound;
    content.userInfo = @{@"lupine" : LNText(args, 5)};
    NSDate* at = [NSDate dateWithTimeIntervalSince1970:ceil([args[3] doubleValue] / 1000)];
    NSString* repeat = LNText(args, 4);
    const NSCalendarUnit time = NSCalendarUnitHour | NSCalendarUnitMinute | NSCalendarUnitSecond;
    const NSCalendarUnit units = [repeat isEqualToString:@"day"] ? time : [repeat isEqualToString:@"week"] ? time | NSCalendarUnitWeekday : time | NSCalendarUnitYear | NSCalendarUnitMonth | NSCalendarUnitDay;
    // one for a moment that has passed would never come
    const BOOL now = !repeat.length && at.timeIntervalSinceNow < 1;
    UNNotificationTrigger* trigger = now ? nil : [UNCalendarNotificationTrigger triggerWithDateMatchingComponents:[NSCalendar.currentCalendar components:units fromDate:at] repeats:repeat.length > 0];
    UNNotificationRequest* request = [UNNotificationRequest requestWithIdentifier:LNText(args, 0) content:content trigger:trigger];
    // without the permission it is dropped silently
    [center getNotificationSettingsWithCompletionHandler:^(UNNotificationSettings* settings) {
      if (settings.authorizationStatus == UNAuthorizationStatusNotDetermined || settings.authorizationStatus == UNAuthorizationStatusDenied) dispatch_async(dispatch_get_main_queue(), ^{ done(nil, @"notifications: denied"); });
      else [center addNotificationRequest:request withCompletionHandler:^(NSError* error) { answer(nil, error); }];
    }];
  } else if ([name isEqualToString:@"cancel"]) {
    [center removePendingNotificationRequestsWithIdentifiers:@[ LNText(args, 0) ]];
    [center removeDeliveredNotificationsWithIdentifiers:@[ LNText(args, 0) ]];
    answer(nil, nil);
  } else if ([name isEqualToString:@"cancelAll"]) {
    [center removeAllPendingNotificationRequests];
    [center removeAllDeliveredNotifications];
    answer(nil, nil);
  } else if ([name isEqualToString:@"pending"]) {
    [center getPendingNotificationRequestsWithCompletionHandler:^(NSArray<UNNotificationRequest*>* requests) {
      NSMutableArray* list = [NSMutableArray array];
      for (UNNotificationRequest* r in requests) {
        NSDate* next = [r.trigger isKindOfClass:UNCalendarNotificationTrigger.class] ? ((UNCalendarNotificationTrigger*)r.trigger).nextTriggerDate : nil;
        [list addObject:[@[ r.identifier, r.content.title ?: @"", r.content.body ?: @"", @(floor(next.timeIntervalSince1970 * 1000)) ] componentsJoinedByString:@"\u001f"]];
      }
      answer([list componentsJoinedByString:@"\u001e"], nil);
    }];
  } else if ([name isEqualToString:@"setBadge"]) {
    const NSInteger count = [args[0] integerValue];
#if TARGET_OS_OSX
    NSApp.dockTile.badgeLabel = count ? @(count).stringValue : nil;
    answer(nil, nil);
#else
    if (@available(iOS 16.0, *)) {
      [center setBadgeCount:count withCompletionHandler:^(NSError* error) { answer(nil, error); }];
    } else {
      UIApplication.sharedApplication.applicationIconBadgeNumber = count;
      answer(nil, nil);
    }
#endif
  } else {
    return NO;
  }
  return YES;
}

// also while the app is in front
- (void)userNotificationCenter:(UNUserNotificationCenter*)center willPresentNotification:(UNNotification*)n withCompletionHandler:(void (^)(UNNotificationPresentationOptions))done {
  done(UNNotificationPresentationOptionBanner | UNNotificationPresentationOptionList | UNNotificationPresentationOptionSound);
}

- (void)userNotificationCenter:(UNUserNotificationCenter*)center didReceiveNotificationResponse:(UNNotificationResponse*)response withCompletionHandler:(void (^)(void))done {
  UNNotificationRequest* r = response.notification.request;
  NSString* data = r.content.userInfo[@"lupine"];
  if (data && [response.actionIdentifier isEqualToString:UNNotificationDefaultActionIdentifier])
    // where it comes from, in front (onNotification in device.ts); only the system calls this
    dispatch_async(dispatch_get_main_queue(), ^{ [self.host emit:@"notification" payload:[NSString stringWithFormat:@"\x01%@\n%@\n%@", [r.trigger isKindOfClass:UNPushNotificationTrigger.class] ? @"push" : @"local", r.identifier, data]]; });
  done();
}
@end
