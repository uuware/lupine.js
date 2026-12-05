// desktop.*: folders, dialogs, files that are dropped on the window. See src/desktop.ts.
#import "apple/module.h"

@interface LNDesktop : LNModule <NSWindowDelegate, NSDraggingDestination>
@end

@implementation LNDesktop
LN_MODULE
+ (NSString*)area { return @"desktop"; }

- (id)callSync:(NSString*)name args:(NSArray*)args {
  if ([name isEqualToString:@"folder"]) {
    NSString* kind = LNText(args, 0);
    if ([kind isEqualToString:@"program"]) return NSBundle.mainBundle.resourcePath;
    if ([kind isEqualToString:@"home"]) return NSHomeDirectory();
    if ([kind isEqualToString:@"temp"]) return [NSTemporaryDirectory() stringByStandardizingPath];
    return NSSearchPathForDirectoriesInDomains([kind isEqualToString:@"videos"] ? NSMoviesDirectory : NSDownloadsDirectory, NSUserDomainMask, YES).firstObject;
  }
  // the title of the window: setTitle of lupine.native.core (title: for the checks)
  if ([name isEqualToString:@"setTitle"]) {
    self.host.controller.title = LNText(args, 0);
    return nil;
  }
  if ([name isEqualToString:@"title"]) return self.host.controller.title;
  if ([name isEqualToString:@"acceptDrops"]) {
    // what no view wants comes to the window, and from there to its delegate
    [self.host.controller registerForDraggedTypes:@[ NSPasteboardTypeFileURL ]];
    self.host.controller.delegate = self;
    return nil;
  }
  return [super callSync:name args:args];
}

- (BOOL)call:(NSString*)name args:(NSArray*)args done:(void (^)(id, NSString*))done {
  NSWindow* window = self.host.controller;
  if ([name isEqualToString:@"pickFolder"]) {
    NSOpenPanel* panel = [NSOpenPanel openPanel];
    panel.canChooseFiles = NO;
    panel.canChooseDirectories = panel.canCreateDirectories = YES;
    [panel beginSheetModalForWindow:window completionHandler:^(NSModalResponse r) { done(r == NSModalResponseOK ? panel.URL.path : @"", nil); }];
  } else if ([name isEqualToString:@"saveFile"]) {
    NSSavePanel* panel = [NSSavePanel savePanel];
    panel.nameFieldStringValue = LNText(args, 0);
    [panel beginSheetModalForWindow:window completionHandler:^(NSModalResponse r) { done(r == NSModalResponseOK ? panel.URL.path : @"", nil); }];
  } else if ([name isEqualToString:@"reveal"]) {
    [NSWorkspace.sharedWorkspace activateFileViewerSelectingURLs:@[ [NSURL fileURLWithPath:LNText(args, 0)] ]];
    done(nil, nil);
  } else if ([name isEqualToString:@"open"]) {
    const BOOL ok = [NSWorkspace.sharedWorkspace openURL:[NSURL fileURLWithPath:LNText(args, 0)]];
    done(nil, ok ? nil : @"cannot open");
  } else {
    return NO;
  }
  return YES;
}

- (NSDragOperation)draggingEntered:(id<NSDraggingInfo>)info { return NSDragOperationCopy; }

- (BOOL)performDragOperation:(id<NSDraggingInfo>)info {
  NSArray<NSURL*>* urls = [info.draggingPasteboard readObjectsForClasses:@[ NSURL.class ] options:@{NSPasteboardURLReadingFileURLsOnlyKey : @YES}];
  if (!urls.count) return NO;
  NSView* content = self.host.controller.contentView;
  const NSPoint at = [content convertPoint:info.draggingLocation fromView:nil];
  NSMutableArray* lines = [NSMutableArray arrayWithObject:[NSString stringWithFormat:@"%g,%g", at.x, content.isFlipped ? at.y : content.bounds.size.height - at.y]];
  for (NSURL* url in urls) [lines addObject:url.path];
  [self.host emit:@"drop" payload:[lines componentsJoinedByString:@"\n"]];
  return YES;
}
@end
