// pdf.*: pages of PDF files as pictures (PDFKit)
#import <CoreGraphics/CoreGraphics.h>
#import <ImageIO/ImageIO.h>
#import <apple/module.h>
#if TARGET_OS_OSX
#import <Quartz/Quartz.h>
#else
#import <PDFKit/PDFKit.h>
#endif

@interface LNPdf : LNModule
@end

@implementation LNPdf
LN_MODULE
+ (NSString*)area { return @"pdf"; }

static PDFDocument* openPdf(NSURL* url, NSString** error) {
  PDFDocument* document = url ? [[PDFDocument alloc] initWithURL:url] : nil;
  if (!document) *error = @"cannot read the PDF file";
  else if (document.isLocked) *error = @"the PDF file has a password";
  return *error ? nil : document;
}

static CGSize shownSize(PDFPage* page) {
  const CGRect box = [page boundsForBox:kPDFDisplayBoxCropBox];
  return page.rotation % 180 ? CGSizeMake(box.size.height, box.size.width) : box.size;
}

static NSString* renderPage(PDFDocument* document, NSInteger index, size_t width, NSString* path) {
  PDFPage* page = index >= 0 && index < (NSInteger)document.pageCount ? [document pageAtIndex:index] : nil;
  if (!page) return @"no such page";
  const CGSize size = shownSize(page);
  const CGFloat scale = width / size.width;
  const size_t height = MAX(1, (size_t)lround(size.height * scale));
  CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
  CGContextRef ctx = CGBitmapContextCreate(nullptr, width, height, 8, 0, space, (CGBitmapInfo)kCGImageAlphaNoneSkipLast);
  CGColorSpaceRelease(space);
  if (!ctx) return @"the page is too large";
  CGContextSetRGBFillColor(ctx, 1, 1, 1, 1);
  CGContextFillRect(ctx, CGRectMake(0, 0, width, height));
  CGContextScaleCTM(ctx, scale, scale);
  // with the annotations; it takes care of the rotation and the box
  [page drawWithBox:kPDFDisplayBoxCropBox toContext:ctx];
  CGImageRef image = CGBitmapContextCreateImage(ctx);
  CGContextRelease(ctx);
  CGImageDestinationRef file = CGImageDestinationCreateWithURL((__bridge CFURLRef)[NSURL fileURLWithPath:path], CFSTR("public.png"), 1, nullptr);
  bool ok = false;
  if (file) {
    CGImageDestinationAddImage(file, image, nullptr);
    ok = CGImageDestinationFinalize(file);
    CFRelease(file);
  }
  CGImageRelease(image);
  return ok ? nil : @"cannot write the picture";
}

- (BOOL)call:(NSString*)name args:(NSArray*)args done:(void (^)(id, NSString*))done {
  const BOOL pages = [name isEqualToString:@"pages"];
  if (!pages && ![name isEqualToString:@"render"]) return NO;
  NSURL* url = [self.host urlOf:LNText(args, 0)];
  static dispatch_queue_t queue = dispatch_queue_create("lupine.pdf", DISPATCH_QUEUE_SERIAL);
  dispatch_async(queue, ^{
    @autoreleasepool {
      NSString* error = nil;
      NSMutableString* answer = nil;
      PDFDocument* document = openPdf(url, &error);
      if (document && pages) {
        answer = [NSMutableString string];
        for (NSUInteger i = 0; i < document.pageCount; i++) {
          const CGSize size = shownSize([document pageAtIndex:i]);
          [answer appendFormat:@"%g,%g\n", size.width, size.height];
        }
      } else if (document) {
        error = renderPage(document, [LNArg(args, 1) integerValue], (size_t)MAX(1, [LNArg(args, 2) integerValue]), LNText(args, 3));
      }
      dispatch_async(dispatch_get_main_queue(), ^{ done(answer, error); });
    }
  });
  return YES;
}
@end
