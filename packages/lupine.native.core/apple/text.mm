// Fonts of the app, and where the parts of a text are.
#import "apple_host.h"
#import <CoreText/CoreText.h>

namespace lupine {

namespace {
NSMutableDictionary<NSString*, id>* fonts() {
  static NSMutableDictionary* all = [NSMutableDictionary dictionary]; // CTFontDescriptor
  return all;
}
} // namespace

NSString* addFont(NSString* family, NSData* data) {
  CTFontDescriptorRef font = data.length ? CTFontManagerCreateFontDescriptorFromData((__bridge CFDataRef)data) : nullptr;
  if (!font) return @"not a font file";
  fonts()[family] = CFBridgingRelease(font);
  return nil;
}

LNFont* ownFont(const std::string& family, double size) {
  if (family.empty()) return nil;
  id font = fonts()[[NSString stringWithUTF8String:family.c_str()] ?: @""];
  return font ? (LNFont*)CFBridgingRelease(CTFontCreateWithFontDescriptor((__bridge CTFontDescriptorRef)font, size, nullptr)) : nil;
}

NSString* const kSpanAttribute = @"LNSpan";
NSString* const kBackAttribute = @"LNBack";

// as the labels do it
static NSTextStorage* layOut(NSAttributedString* text, CGSize size, int lines) {
  NSMutableAttributedString* copy = [text mutableCopy];
  // a truncated paragraph would be one line
  [copy enumerateAttribute:NSParagraphStyleAttributeName inRange:NSMakeRange(0, copy.length) options:0 usingBlock:^(NSParagraphStyle* style, NSRange range, BOOL*) {
    NSMutableParagraphStyle* wrapping = [style mutableCopy] ?: [NSMutableParagraphStyle new];
    wrapping.lineBreakMode = NSLineBreakByWordWrapping;
    [copy addAttribute:NSParagraphStyleAttributeName value:wrapping range:range];
  }];
  NSTextStorage* storage = [[NSTextStorage alloc] initWithAttributedString:copy];
  NSLayoutManager* layout = [NSLayoutManager new];
  NSTextContainer* box = [[NSTextContainer alloc] initWithSize:CGSizeMake(size.width, CGFLOAT_MAX)];
  box.lineFragmentPadding = 0;
  box.maximumNumberOfLines = (NSUInteger)lines;
  [layout addTextContainer:box];
  [storage addLayoutManager:layout];
  [layout ensureLayoutForTextContainer:box];
  return storage;
}

void paintBacks(NSAttributedString* text, CGSize size, int lines, CGPoint origin) {
  __block bool some = false;
  [text enumerateAttribute:kBackAttribute inRange:NSMakeRange(0, text.length) options:0 usingBlock:^(id color, NSRange, BOOL* stop) { some = some || color; }];
  if (!some) return;
  NSTextStorage* storage = layOut(text, size, lines);
  NSLayoutManager* layout = storage.layoutManagers.firstObject;
  [storage enumerateAttribute:kBackAttribute inRange:NSMakeRange(0, storage.length) options:0 usingBlock:^(LNColor* color, NSRange range, BOOL*) {
    if (!color) return;
    LNFont* font = [storage attribute:NSFontAttributeName atIndex:range.location effectiveRange:nil];
    const NSRange glyphs = [layout glyphRangeForCharacterRange:range actualCharacterRange:nil];
    [layout enumerateLineFragmentsForGlyphRange:glyphs usingBlock:^(CGRect line, CGRect, NSTextContainer* box, NSRange all, BOOL*) {
      const NSRange part = NSIntersectionRange(all, glyphs);
      const CGRect where = [layout boundingRectForGlyphRange:part inTextContainer:box];
      const CGFloat baseline = line.origin.y + [layout locationForGlyphAtIndex:part.location].y;
      const CGRect r = CGRectMake(origin.x + where.origin.x, origin.y + baseline - font.ascender, where.size.width, font.ascender - font.descender);
      [color setFill];
#if TARGET_OS_OSX
      NSRectFillUsingOperation(r, NSCompositingOperationSourceOver);
#else
      UIRectFillUsingBlendMode(r, kCGBlendModeNormal);
#endif
    }];
  }];
}

int spanAt(NSAttributedString* text, CGSize size, int lines, CGPoint point) {
  NSTextStorage* storage = layOut(text, size, lines);
  NSLayoutManager* layout = storage.layoutManagers.firstObject;
  NSTextContainer* box = layout.textContainers.firstObject;
  if (!layout.numberOfGlyphs) return -1;
  const NSUInteger glyph = [layout glyphIndexForPoint:point inTextContainer:box];
  if (!CGRectContainsPoint([layout boundingRectForGlyphRange:NSMakeRange(glyph, 1) inTextContainer:box], point)) return -1;
  NSNumber* id = [storage attribute:kSpanAttribute atIndex:[layout characterIndexForGlyphAtIndex:glyph] effectiveRange:nil];
  return id ? id.intValue : -1;
}

} // namespace lupine
