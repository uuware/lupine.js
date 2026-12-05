// WebSocket, see src/websocket.ts
#import "module.h"

@interface LNWebSockets : LNModule <NSURLSessionWebSocketDelegate>
@end

@implementation LNWebSockets {
  NSURLSession* _session;
  NSMutableDictionary<NSString*, NSURLSessionWebSocketTask*>* _tasks;
}
LN_MODULE
+ (NSString*)area { return @"ws"; }

- (BOOL)call:(NSString*)name args:(NSArray*)args done:(void (^)(id, NSString*))done {
  NSString* key = [LNArg(args, 0) stringValue];
  if ([name isEqualToString:@"open"]) {
    NSURL* url = [NSURL URLWithString:LNText(args, 1)];
    if (!url.host) return done(nil, @"bad url"), YES;
    if (!_session) {
      _tasks = [NSMutableDictionary dictionary];
      NSURLSessionConfiguration* config = NSURLSessionConfiguration.ephemeralSessionConfiguration;
      config.HTTPCookieStorage = nil;
      _session = [NSURLSession sessionWithConfiguration:config delegate:self delegateQueue:NSOperationQueue.mainQueue];
    }
    NSArray* protocols = LNText(args, 2).length ? [LNText(args, 2) componentsSeparatedByString:@", "] : @[];
    NSURLSessionWebSocketTask* task = [_session webSocketTaskWithURL:url protocols:protocols];
    task.maximumMessageSize = 64 << 20;
    task.taskDescription = key;
    _tasks[key] = task;
    [task resume];
    [self receive:task];
    done(nil, nil);
  } else if ([name isEqualToString:@"send"]) {
    id data = LNArg(args, 1);
    NSURLSessionWebSocketMessage* message = [data isKindOfClass:NSData.class] ? [[NSURLSessionWebSocketMessage alloc] initWithData:data] : [[NSURLSessionWebSocketMessage alloc] initWithString:data ?: @""];
    [_tasks[key] sendMessage:message completionHandler:^(NSError* error) { done(nil, error.localizedDescription); }];
  } else if ([name isEqualToString:@"close"]) {
    [_tasks[key] cancelWithCloseCode:(NSURLSessionWebSocketCloseCode)[LNArg(args, 1) integerValue] reason:[LNText(args, 2) dataUsingEncoding:NSUTF8StringEncoding]];
    done(nil, nil);
  } else {
    return NO;
  }
  return YES;
}

- (void)receive:(NSURLSessionWebSocketTask*)task {
  [task receiveMessageWithCompletionHandler:^(NSURLSessionWebSocketMessage* message, NSError* error) {
    if (!message) return; // the end of the task tells
    if (message.type == NSURLSessionWebSocketMessageTypeString) {
      [self send:task kind:@"text" rest:message.string];
    } else {
      const uint32_t number = (uint32_t)task.taskDescription.integerValue;
      NSMutableData* bytes = [NSMutableData dataWithBytes:&number length:4];
      [bytes appendData:message.data];
      [self.host emit:@"ws" payload:bytes];
    }
    [self receive:task];
  }];
}

- (void)send:(NSURLSessionTask*)task kind:(NSString*)kind rest:(NSString*)rest {
  [self.host emit:@"ws" payload:[NSString stringWithFormat:@"%@,%@,%@", task.taskDescription, kind, rest ?: @""]];
}

- (void)URLSession:(NSURLSession*)session webSocketTask:(NSURLSessionWebSocketTask*)task didOpenWithProtocol:(NSString*)protocol {
  [self send:task kind:@"open" rest:protocol];
}

- (void)URLSession:(NSURLSession*)session task:(NSURLSessionTask*)task didCompleteWithError:(NSError*)error {
  NSURLSessionWebSocketTask* socket = (NSURLSessionWebSocketTask*)task;
  [_tasks removeObjectForKey:task.taskDescription];
  const NSInteger code = socket.closeCode;
  if (code == NSURLSessionWebSocketCloseCodeInvalid || code == NSURLSessionWebSocketCloseCodeAbnormalClosure) {
    [self send:task kind:@"error" rest:error.localizedDescription ?: @"connection lost"];
    [self send:task kind:@"close" rest:@"1006,0,"];
  } else {
    NSString* reason = socket.closeReason ? [[NSString alloc] initWithData:socket.closeReason encoding:NSUTF8StringEncoding] : nil;
    [self send:task kind:@"close" rest:[NSString stringWithFormat:@"%ld,1,%@", (long)code, reason ?: @""]];
  }
}
@end
