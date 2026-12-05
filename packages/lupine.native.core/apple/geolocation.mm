// Built-in module of iOS and macOS: geolocation, only in apps with the permission 'location' (the App Store wants a
// usage text from every app that contains this). See src/device.ts.
#import "module.h"

#import <CoreLocation/CoreLocation.h>

typedef void (^LNDone)(id value, NSString* error);

@interface LNGeolocation : LNModule <CLLocationManagerDelegate>
@end

@implementation LNGeolocation {
  CLLocationManager* _manager;
  NSMutableArray<void (^)(void)>* _asking;
  NSMutableArray<LNDone>* _getting;
  BOOL _watching;
}
LN_MODULE
+ (NSString*)area { return @"geolocation"; }

- (BOOL)call:(NSString*)name args:(NSArray*)args done:(LNDone)done {
  if (!_manager) {
    _asking = [NSMutableArray array];
    _getting = [NSMutableArray array];
    _manager = [CLLocationManager new];
    _manager.delegate = self;
  }
  if ([name isEqualToString:@"stop"]) {
    _watching = NO;
    [_manager stopUpdatingLocation];
    return done(nil, nil), YES;
  }
  void (^go)(void) = ^{
    const CLAuthorizationStatus status = self->_manager.authorizationStatus;
    const BOOL allowed = status != kCLAuthorizationStatusDenied && status != kCLAuthorizationStatusRestricted;
    if ([name isEqualToString:@"permission"]) return done(allowed ? @"granted" : @"denied", nil);
    if (!allowed) return done(nil, @"location: denied");
    self->_manager.desiredAccuracy = [args[0] boolValue] ? kCLLocationAccuracyBest : kCLLocationAccuracyHundredMeters;
    if ([name isEqualToString:@"start"]) {
      self->_watching = YES;
      [self->_manager startUpdatingLocation];
      done(nil, nil);
    } else if (self->_watching && self->_manager.location) {
      done([self text:self->_manager.location], nil);
    } else {
      [self->_getting addObject:done];
      if (!self->_watching) [self->_manager requestLocation];
    }
  };
  if (_manager.authorizationStatus != kCLAuthorizationStatusNotDetermined) return go(), YES;
  [_asking addObject:go];
  [_manager requestWhenInUseAuthorization];
  return YES;
}

- (NSString*)text:(CLLocation*)l {
  NSString* altitude = l.verticalAccuracy > 0 ? @(l.altitude).stringValue : @"";
  NSString* heading = l.course >= 0 ? @(l.course).stringValue : @"";
  NSString* speed = l.speed >= 0 ? @(l.speed).stringValue : @"";
  return [NSString stringWithFormat:@"%.8f,%.8f,%g,%@,%@,%@,%.0f", l.coordinate.latitude, l.coordinate.longitude, l.horizontalAccuracy, altitude, heading, speed, l.timestamp.timeIntervalSince1970 * 1000];
}

- (void)finish:(NSString*)text error:(NSString*)error {
  NSArray<LNDone>* list = _getting.copy;
  [_getting removeAllObjects];
  for (LNDone done in list) done(text, error);
}

- (void)locationManagerDidChangeAuthorization:(CLLocationManager*)manager {
  if (manager.authorizationStatus == kCLAuthorizationStatusNotDetermined) return;
  NSArray* list = _asking.copy;
  [_asking removeAllObjects];
  for (void (^go)(void) in list) go();
}
- (void)locationManager:(CLLocationManager*)manager didUpdateLocations:(NSArray<CLLocation*>*)locations {
  NSString* text = [self text:locations.lastObject];
  [self finish:text error:nil];
  if (_watching) [self.host emit:@"geolocation" payload:text];
}
- (void)locationManager:(CLLocationManager*)manager didFailWithError:(NSError*)error { [self finish:nil error:error.localizedDescription]; }
@end
