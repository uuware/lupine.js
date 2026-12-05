// picture.decode, picture.encode (src/picture.ts)
#import <CoreGraphics/CoreGraphics.h>
#import <ImageIO/ImageIO.h>
#import "module.h"

@interface LNPictureModule : LNModule
@end

@implementation LNPictureModule
LN_MODULE
+ (NSString*)area { return @"picture"; }

static NSData* decode(NSData* data, NSUInteger max) {
  CGImageSourceRef source = CGImageSourceCreateWithData((__bridge CFDataRef)data, nil);
  if (!source) return nil;
  NSDictionary* info = CFBridgingRelease(CGImageSourceCopyPropertiesAtIndex(source, 0, nil));
  const NSUInteger largest = MAX([info[(id)kCGImagePropertyPixelWidth] unsignedIntegerValue], [info[(id)kCGImagePropertyPixelHeight] unsignedIntegerValue]);
  // turned as the camera was held, and not larger than wanted
  NSDictionary* options = @{
    (id)kCGImageSourceCreateThumbnailFromImageAlways : @YES,
    (id)kCGImageSourceCreateThumbnailWithTransform : @YES,
    (id)kCGImageSourceShouldCacheImmediately : @YES,
    (id)kCGImageSourceThumbnailMaxPixelSize : @(max && max < largest ? max : largest)
  };
  CGImageRef image = largest ? CGImageSourceCreateThumbnailAtIndex(source, 0, (__bridge CFDictionaryRef)options) : nil;
  CFRelease(source);
  if (!image) return nil;
  const uint32_t w = (uint32_t)CGImageGetWidth(image), h = (uint32_t)CGImageGetHeight(image);
  NSMutableData* out = [NSMutableData dataWithLength:8 + (size_t)w * h * 4];
  uint32_t* head = (uint32_t*)out.mutableBytes;
  head[0] = w;
  head[1] = h;
  uint8_t* p = (uint8_t*)out.mutableBytes + 8;
  CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
  CGContextRef c = CGBitmapContextCreate(p, w, h, 8, w * 4, space, kCGImageAlphaPremultipliedLast | kCGBitmapByteOrder32Big);
  CGColorSpaceRelease(space);
  if (c) {
    CGContextSetBlendMode(c, kCGBlendModeCopy);
    CGContextDrawImage(c, CGRectMake(0, 0, w, h), image);
    CGContextRelease(c);
  }
  CGImageRelease(image);
  if (!c) return nil;
  for (size_t i = 0, n = (size_t)w * h; i < n; i++, p += 4) {
    const unsigned a = p[3];
    if (a == 255 || a == 0) continue;
    for (int k = 0; k < 3; k++) p[k] = (uint8_t)MIN(255u, (p[k] * 255 + a / 2) / a);
  }
  return out;
}

static NSData* encode(NSData* pixels, size_t w, size_t h, NSString* type, double quality) {
  if (pixels.length < w * h * 4) return nil;
  const bool png = [type isEqualToString:@"image/png"];
  CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
  CGDataProviderRef provider = CGDataProviderCreateWithCFData((__bridge CFDataRef)pixels);
  CGImageRef image = CGImageCreate(w, h, 8, 32, w * 4, space, (CGBitmapInfo)(png ? kCGImageAlphaLast : kCGImageAlphaNoneSkipLast) | kCGBitmapByteOrder32Big, provider, nil, false, kCGRenderingIntentDefault);
  CGDataProviderRelease(provider);
  CGColorSpaceRelease(space);
  NSMutableData* out = [NSMutableData data];
  CGImageDestinationRef to = image ? CGImageDestinationCreateWithData((__bridge CFMutableDataRef)out, png ? CFSTR("public.png") : CFSTR("public.jpeg"), 1, nil) : nil;
  bool ok = false;
  if (to) {
    CGImageDestinationAddImage(to, image, (__bridge CFDictionaryRef)(png ? @{} : @{(id)kCGImageDestinationLossyCompressionQuality : @(quality)}));
    ok = CGImageDestinationFinalize(to);
    CFRelease(to);
  }
  if (image) CGImageRelease(image);
  return ok ? out : nil;
}

- (BOOL)call:(NSString*)name args:(NSArray*)args done:(void (^)(id, NSString*))done {
  NSData* (^work)(void) = nil;
  if ([name isEqualToString:@"decode"]) {
    NSData* data = LNArg(args, 0);
    const NSUInteger max = [LNArg(args, 1) unsignedIntegerValue];
    work = ^{ return decode(data, max); };
  } else if ([name isEqualToString:@"encode"]) {
    NSData* pixels = LNArg(args, 0);
    const size_t w = [LNArg(args, 1) unsignedLongValue], h = [LNArg(args, 2) unsignedLongValue];
    NSString* type = LNText(args, 3);
    const double quality = [LNArg(args, 4) doubleValue];
    if (![@[ @"image/jpeg", @"image/png" ] containsObject:type]) return done(nil, [@"can't write " stringByAppendingString:type]), YES;
    work = ^{ return encode(pixels, w, h, type, quality); };
  }
  if (!work) return NO;
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    @autoreleasepool {
      NSData* out = work();
      dispatch_async(dispatch_get_main_queue(), ^{ done(out, out ? nil : @"not an image"); });
    }
  });
  return YES;
}
@end
