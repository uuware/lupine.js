// What plays, on the lock screen and in the control center, and the keys of a headset (iOS, macOS), only in apps with the
// permission 'backgroundAudio'. See mediaControls in src/device.ts.
#import "module.h"

#import <AVFoundation/AVFoundation.h>
#import <ImageIO/ImageIO.h>
#import <MediaPlayer/MediaPlayer.h>

@interface LNPlayback : LNModule
@end

@implementation LNPlayback {
  BOOL _listens, _playing;
  NSString* _artworkPath;
  MPMediaItemArtwork* _artwork;
}
LN_MODULE
+ (NSString*)area { return @"playback"; }

- (void)tell:(NSString*)action { [self.host emit:@"playback" payload:action]; }

- (void)listen {
  if (_listens) return;
  _listens = YES;
  MPRemoteCommandCenter* c = MPRemoteCommandCenter.sharedCommandCenter;
  __weak LNPlayback* weak = self;
  void (^on)(MPRemoteCommand*, NSString*) = ^(MPRemoteCommand* command, NSString* action) {
    [command addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent*) {
      dispatch_async(dispatch_get_main_queue(), ^{ [weak tell:action]; });
      return MPRemoteCommandHandlerStatusSuccess;
    }];
  };
  on(c.playCommand, @"play");
  on(c.pauseCommand, @"pause");
  on(c.togglePlayPauseCommand, @"toggle");
  on(c.stopCommand, @"stop");
  on(c.nextTrackCommand, @"next");
  on(c.previousTrackCommand, @"previous");
  on(c.skipForwardCommand, @"forward");
  on(c.skipBackwardCommand, @"backward");
  [c.changePlaybackPositionCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent* e) {
    NSString* text = [NSString stringWithFormat:@"seek,%g", ((MPChangePlaybackPositionCommandEvent*)e).positionTime];
    dispatch_async(dispatch_get_main_queue(), ^{ [weak tell:text]; });
    return MPRemoteCommandHandlerStatusSuccess;
  }];
#if !TARGET_OS_OSX
  NSNotificationCenter* center = NSNotificationCenter.defaultCenter;
  // a call, an alarm, another app that plays
  [center addObserverForName:AVAudioSessionInterruptionNotification object:nil queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification* n) {
    LNPlayback* me = weak;
    if (!me) return;
    if ([n.userInfo[AVAudioSessionInterruptionTypeKey] unsignedIntegerValue] == AVAudioSessionInterruptionTypeBegan) {
      if (me->_playing) [me tell:@"pause"];
    } else if ([n.userInfo[AVAudioSessionInterruptionOptionKey] unsignedIntegerValue] & AVAudioSessionInterruptionOptionShouldResume) [me tell:@"play"];
  }];
  // the headphones are pulled out
  [center addObserverForName:AVAudioSessionRouteChangeNotification object:nil queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification* n) {
    LNPlayback* me = weak;
    if (me && me->_playing && [n.userInfo[AVAudioSessionRouteChangeReasonKey] unsignedIntegerValue] == AVAudioSessionRouteChangeReasonOldDeviceUnavailable) [me tell:@"pause"];
  }];
#endif
}

- (MPMediaItemArtwork*)artworkOf:(NSString*)path {
  if (!path.length) return nil;
  if ([path isEqualToString:_artworkPath]) return _artwork;
  _artworkPath = path;
  _artwork = nil;
  NSURL* url = [self.host urlOf:path];
  if (!url.isFileURL) return nil;
#if TARGET_OS_OSX
  NSImage* image = [[NSImage alloc] initWithContentsOfURL:url];
  if (image) _artwork = [[MPMediaItemArtwork alloc] initWithBoundsSize:image.size requestHandler:^NSImage*(CGSize) { return image; }];
#else
  UIImage* image = [UIImage imageWithContentsOfFile:url.path];
  if (image) _artwork = [[MPMediaItemArtwork alloc] initWithBoundsSize:image.size requestHandler:^UIImage*(CGSize) { return image; }];
#endif
  return _artwork;
}

- (BOOL)call:(NSString*)name args:(NSArray*)args done:(void (^)(id, NSString*))done {
  MPNowPlayingInfoCenter* center = MPNowPlayingInfoCenter.defaultCenter;
  if ([name isEqualToString:@"clear"]) {
    center.nowPlayingInfo = nil;
    if (@available(iOS 13, *)) center.playbackState = MPNowPlayingPlaybackStateStopped;
#if !TARGET_OS_OSX
    // what another app played before goes on
    if (_playing) [AVAudioSession.sharedInstance setActive:NO withOptions:AVAudioSessionSetActiveOptionNotifyOthersOnDeactivation error:nil];
#endif
    _playing = NO;
    done(nil, nil);
    return YES;
  }
  if (![name isEqualToString:@"set"]) return NO;
  // title, subtitle, album, artwork, actions, playing, duration, position
  [self listen];
  const BOOL playing = [LNArg(args, 5) boolValue];
#if !TARGET_OS_OSX
  if (playing && !_playing) {
    // the silent switch doesn't count, and it goes on with a locked screen
    NSError* error = nil;
    AVAudioSession* session = AVAudioSession.sharedInstance;
    [session setCategory:AVAudioSessionCategoryPlayback mode:AVAudioSessionModeSpokenAudio options:0 error:&error];
    if (!error) [session setActive:YES error:&error];
    if (error) return done(nil, error.localizedDescription), YES;
  }
#endif
  _playing = playing;
  NSArray<NSString*>* actions = [LNText(args, 4) componentsSeparatedByString:@","];
  MPRemoteCommandCenter* c = MPRemoteCommandCenter.sharedCommandCenter;
  c.nextTrackCommand.enabled = [actions containsObject:@"next"];
  c.previousTrackCommand.enabled = [actions containsObject:@"previous"];
  c.skipForwardCommand.enabled = [actions containsObject:@"forward"];
  c.skipBackwardCommand.enabled = [actions containsObject:@"backward"];
  c.skipForwardCommand.preferredIntervals = c.skipBackwardCommand.preferredIntervals = @[ @15 ];
  c.changePlaybackPositionCommand.enabled = [actions containsObject:@"seek"];
  NSMutableDictionary* info = [@{
    MPMediaItemPropertyTitle : LNText(args, 0),
    MPMediaItemPropertyArtist : LNText(args, 1),
    MPMediaItemPropertyAlbumTitle : LNText(args, 2),
    MPNowPlayingInfoPropertyPlaybackRate : @(playing ? 1.0 : 0.0),
    MPNowPlayingInfoPropertyElapsedPlaybackTime : LNArg(args, 7) ?: @0,
  } mutableCopy];
  if ([LNArg(args, 6) doubleValue] > 0) info[MPMediaItemPropertyPlaybackDuration] = LNArg(args, 6);
  if (MPMediaItemArtwork* artwork = [self artworkOf:LNText(args, 3)]) info[MPMediaItemPropertyArtwork] = artwork;
  center.nowPlayingInfo = info;
  if (@available(iOS 13, *)) center.playbackState = playing ? MPNowPlayingPlaybackStatePlaying : MPNowPlayingPlaybackStatePaused;
  done(nil, nil);
  return YES;
}
@end
