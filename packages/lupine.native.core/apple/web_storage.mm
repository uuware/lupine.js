// webStorage.read: the localStorage of an address of the WebView (src/web-storage.ts)
#import <WebKit/WebKit.h>
#import "module.h"

@interface LNWebStorage : LNModule <WKURLSchemeHandler, WKNavigationDelegate>
@end

@implementation LNWebStorage {
  WKWebView* _view; // while it reads
  void (^_done)(id, NSString*);
}
LN_MODULE
+ (NSString*)area { return @"webStorage"; }

- (BOOL)call:(NSString*)name args:(NSArray*)args done:(void (^)(id, NSString*))done {
  if (![name isEqualToString:@"read"]) return NO;
  NSURL* url = [NSURL URLWithString:[LNText(args, 0) stringByAppendingString:@"/"]];
  // a WebView that has been used left this folder
  NSString* folder = [NSSearchPathForDirectoriesInDomains(NSLibraryDirectory, NSUserDomainMask, YES).firstObject stringByAppendingPathComponent:@"WebKit"];
  if (!url.scheme || _view || ![NSFileManager.defaultManager fileExistsAtPath:folder]) {
    done(@"{}", nil);
    return YES;
  }
  _done = done;
  WKWebViewConfiguration* config = [WKWebViewConfiguration new];
  if (![WKWebView handlesURLScheme:url.scheme]) [config setURLSchemeHandler:self forURLScheme:url.scheme];
  _view = [[WKWebView alloc] initWithFrame:CGRectZero configuration:config];
  _view.navigationDelegate = self;
  [self.host.controller.view addSubview:_view]; // outside of a window it may be stopped
  // an address of the web isn't asked for
  if ([WKWebView handlesURLScheme:url.scheme]) [_view loadHTMLString:@"" baseURL:url];
  else [_view loadRequest:[NSURLRequest requestWithURL:url]];
  __weak LNWebStorage* weak = self;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 8 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{ [weak end:nil error:@"the WebView doesn't answer"]; });
  return YES;
}

- (void)end:(id)value error:(NSString*)error {
  if (!_view) return;
  [_view removeFromSuperview];
  _view = nil;
  _done(value, error);
  _done = nil;
}

- (void)webView:(WKWebView*)view didFinishNavigation:(WKNavigation*)navigation {
  [view evaluateJavaScript:@"JSON.stringify(Object.assign({}, localStorage))"
         completionHandler:^(id value, NSError* error) { [self end:value error:error.localizedDescription]; }];
}
- (void)webView:(WKWebView*)view didFailProvisionalNavigation:(WKNavigation*)navigation withError:(NSError*)error { [self end:nil error:error.localizedDescription]; }

- (void)webView:(WKWebView*)view startURLSchemeTask:(id<WKURLSchemeTask>)task {
  [task didReceiveResponse:[[NSURLResponse alloc] initWithURL:task.request.URL MIMEType:@"text/html" expectedContentLength:0 textEncodingName:@"utf-8"]];
  [task didFinish];
}
- (void)webView:(WKWebView*)view stopURLSchemeTask:(id<WKURLSchemeTask>)task {
}
@end
