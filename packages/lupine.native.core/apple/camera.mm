// Built-in module of iOS and macOS: the view 'camera.view'. See src/device.ts.
#import "module.h"

#import <AVFoundation/AVFoundation.h>

#pragma clang diagnostic ignored "-Wdeprecated-declarations"

static NSDictionary<AVMetadataObjectType, NSString*>* barcodes() {
  return @{
    AVMetadataObjectTypeQRCode : @"qr", AVMetadataObjectTypeEAN13Code : @"ean13", AVMetadataObjectTypeEAN8Code : @"ean8", AVMetadataObjectTypeUPCECode : @"upce",
    AVMetadataObjectTypeCode128Code : @"code128", AVMetadataObjectTypeCode39Code : @"code39", AVMetadataObjectTypeITF14Code : @"itf", AVMetadataObjectTypeInterleaved2of5Code : @"itf",
    AVMetadataObjectTypePDF417Code : @"pdf417", AVMetadataObjectTypeAztecCode : @"aztec", AVMetadataObjectTypeDataMatrixCode : @"datamatrix",
  };
}

@interface LNCameraView : LNPlatformView <LNModuleView, AVCapturePhotoCaptureDelegate, AVCaptureFileOutputRecordingDelegate, AVCaptureMetadataOutputObjectsDelegate>
@property(nonatomic, copy) void (^emit)(NSString* event, id payload);
@end

@implementation LNCameraView {
  dispatch_queue_t _queue; // everything that takes time
  AVCaptureSession* _session;
  AVCaptureVideoPreviewLayer* _preview;
  AVCaptureDeviceInput* _input;
  AVCaptureDeviceInput* _microphone;
  AVCapturePhotoOutput* _photo;
  AVCaptureMovieFileOutput* _movie; // while recording
  NSMutableDictionary<NSNumber*, NSString*>* _photos; // id of the settings -> of the call
  NSString* _starting;
  NSString* _stopping;
  BOOL _front, _torch, _allowed, _scan, _gone, _ready;
}

- (instancetype)initWithFrame:(CGRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _queue = dispatch_queue_create("lupine.camera", DISPATCH_QUEUE_SERIAL);
    _session = [AVCaptureSession new];
    _photo = [AVCapturePhotoOutput new];
    _photos = [NSMutableDictionary dictionary];
    _preview = [AVCaptureVideoPreviewLayer layerWithSession:_session];
    _preview.videoGravity = AVLayerVideoGravityResizeAspectFill;
#if TARGET_OS_OSX
    self.wantsLayer = YES;
#endif
    [self.layer addSublayer:_preview];
    __weak LNCameraView* weakSelf = self;
    [AVCaptureDevice requestAccessForMediaType:AVMediaTypeVideo completionHandler:^(BOOL granted) {
      dispatch_async(dispatch_get_main_queue(), ^{
        LNCameraView* me = weakSelf;
        if (!me) return;
        me->_allowed = granted;
        if (granted) [me configure];
        else [me send:@"error" payload:@"camera: denied"];
      });
    }];
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(failed:) name:AVCaptureSessionRuntimeErrorNotification object:_session];
  }
  return self;
}

- (void)send:(NSString*)event payload:(id)payload {
  dispatch_async(dispatch_get_main_queue(), ^{
    if (!self->_gone) self.emit(event, payload);
  });
}
- (void)answer:(NSString*)call path:(NSString*)path error:(NSString*)error {
  if (call) [self send:@"answer" payload:[NSString stringWithFormat:@"%@\n%d\n%@", call, !error, error ?: path ?: @""]];
}
- (void)failed:(NSNotification*)note { [self send:@"error" payload:[note.userInfo[AVCaptureSessionErrorKey] localizedDescription] ?: @"camera error"]; }

- (NSString*)newFile:(NSString*)type {
  NSString* folder = NSSearchPathForDirectoriesInDomains(NSCachesDirectory, NSUserDomainMask, YES).firstObject;
  if (TARGET_OS_OSX) folder = [folder stringByAppendingPathComponent:NSBundle.mainBundle.bundleIdentifier ?: @"lupine"];
  return [folder stringByAppendingPathComponent:[NSString stringWithFormat:@"camera-%@.%@", NSUUID.UUID.UUIDString, type]];
}

- (void)configure {
  if (!_allowed) return;
  const BOOL front = _front, scan = _scan;
  dispatch_async(_queue, ^{
    AVCaptureDevice* device = [AVCaptureDevice defaultDeviceWithDeviceType:AVCaptureDeviceTypeBuiltInWideAngleCamera mediaType:AVMediaTypeVideo position:front ? AVCaptureDevicePositionFront : AVCaptureDevicePositionBack]
        ?: [AVCaptureDevice defaultDeviceWithMediaType:AVMediaTypeVideo];
    if (!device) return [self send:@"error" payload:@"no camera"];
    AVCaptureSession* session = self->_session;
    if (device != self->_input.device) {
      NSError* error = nil;
      AVCaptureDeviceInput* input = [AVCaptureDeviceInput deviceInputWithDevice:device error:&error];
      if (!input) return [self send:@"error" payload:error.localizedDescription];
      [session beginConfiguration];
      if (self->_input) [session removeInput:self->_input];
      self->_input = input;
      if ([session canAddInput:input]) [session addInput:input];
      if (!session.outputs.count) {
        session.sessionPreset = AVCaptureSessionPresetPhoto;
        if ([session canAddOutput:self->_photo]) [session addOutput:self->_photo];
      }
      [session commitConfiguration];
    }
    if (scan) [self scan:session];
    if (!session.running) [session startRunning];
    [self light];
    dispatch_async(dispatch_get_main_queue(), ^{ [self turn]; });
    if (!self->_ready) [self send:@"ready" payload:nil];
    self->_ready = YES;
  });
}

// on the queue; every change of the session switches it off
- (void)light {
  AVCaptureDevice* device = _input.device;
  if (!device.hasTorch || ![device lockForConfiguration:nil]) return;
  device.torchMode = _torch ? AVCaptureTorchModeOn : AVCaptureTorchModeOff;
  [device unlockForConfiguration];
}

- (void)scan:(AVCaptureSession*)session {
  if (@available(macOS 13.0, *)) {
    AVCaptureMetadataOutput* output = nil;
    for (id o in session.outputs)
      if ([o isKindOfClass:AVCaptureMetadataOutput.class]) output = o;
    if (!output) {
      output = [AVCaptureMetadataOutput new];
      if (![session canAddOutput:output]) return [self send:@"error" payload:@"barcodes are not available"];
      [session addOutput:output];
      [output setMetadataObjectsDelegate:self queue:dispatch_get_main_queue()];
    }
    // they depend on the camera
    NSMutableArray* types = [NSMutableArray array];
    for (AVMetadataObjectType t in output.availableMetadataObjectTypes)
      if (barcodes()[t]) [types addObject:t];
    output.metadataObjectTypes = types;
    if (types.count) return;
  }
  [self send:@"error" payload:@"barcodes are not available"];
}

- (void)captureOutput:(AVCaptureOutput*)output didOutputMetadataObjects:(NSArray<AVMetadataObject*>*)objects fromConnection:(AVCaptureConnection*)connection {
  for (AVMetadataObject* o in objects) {
    if (![o isKindOfClass:AVMetadataMachineReadableCodeObject.class]) continue;
    NSString* format = barcodes()[o.type];
    NSString* text = ((AVMetadataMachineReadableCodeObject*)o).stringValue;
    if (!format || !text) continue;
    // UPC-A comes as EAN-13
    const BOOL upc = [format isEqualToString:@"ean13"] && [text hasPrefix:@"0"];
    [self send:@"barcode" payload:[NSString stringWithFormat:@"%@\n%@", upc ? @"upca" : format, upc ? [text substringFromIndex:1] : text]];
  }
}

// ---- the view

- (void)place {
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  _preview.frame = self.bounds;
  [CATransaction commit];
  [self turn];
}
#if TARGET_OS_OSX
- (void)layout {
  [super layout];
  [self place];
}
- (void)turn {}
#else
- (void)layoutSubviews {
  [super layoutSubviews];
  [self place];
}
- (void)turn {
  const UIInterfaceOrientation o = self.window.windowScene.interfaceOrientation;
  // the names of the two are the same for the same thing
  const AVCaptureVideoOrientation v = o == UIInterfaceOrientationLandscapeLeft ? AVCaptureVideoOrientationLandscapeLeft : o == UIInterfaceOrientationLandscapeRight ? AVCaptureVideoOrientationLandscapeRight : o == UIInterfaceOrientationPortraitUpsideDown ? AVCaptureVideoOrientationPortraitUpsideDown : AVCaptureVideoOrientationPortrait;
  for (AVCaptureConnection* c in @[ _preview.connection ?: NSNull.null, [_photo connectionWithMediaType:AVMediaTypeVideo] ?: NSNull.null, [_movie connectionWithMediaType:AVMediaTypeVideo] ?: NSNull.null ])
    if ([c isKindOfClass:AVCaptureConnection.class] && c.supportsVideoOrientation) c.videoOrientation = v;
}
#endif

- (void)setProp:(NSString*)name value:(id)value {
  if ([name isEqualToString:@"facing"]) _front = [value isEqual:@"front"];
  else if ([name isEqualToString:@"torch"]) _torch = [value boolValue];
  else return;
  [self configure];
}
- (void)listen:(NSString*)event {
  if (![event isEqualToString:@"barcode"]) return;
  _scan = YES;
  [self configure];
}

- (void)command:(NSString*)name value:(NSString*)call {
  if (!_ready) return [self answer:call path:nil error:@"the camera isn't ready"];
  if ([name isEqualToString:@"photo"]) {
    AVCapturePhotoSettings* settings = [AVCapturePhotoSettings photoSettingsWithFormat:@{AVVideoCodecKey : AVVideoCodecTypeJPEG}];
    _photos[@(settings.uniqueID)] = call;
    [_photo capturePhotoWithSettings:settings delegate:self];
  } else if ([name isEqualToString:@"startVideo"]) {
    if (_movie) return [self answer:call path:nil error:@"already recording"];
    _movie = [AVCaptureMovieFileOutput new];
    _starting = call;
    [AVCaptureDevice requestAccessForMediaType:AVMediaTypeAudio completionHandler:^(BOOL granted) { [self record:granted]; }];
  } else if ([name isEqualToString:@"stopVideo"]) {
    if (!_movie.recording) return [self answer:call path:nil error:@"not recording"];
    _stopping = call;
    [_movie stopRecording];
  }
}

- (void)record:(BOOL)sound {
  dispatch_async(_queue, ^{
    AVCaptureSession* session = self->_session;
    AVCaptureDevice* microphone = sound ? [AVCaptureDevice defaultDeviceWithMediaType:AVMediaTypeAudio] : nil;
    [session beginConfiguration];
    session.sessionPreset = AVCaptureSessionPresetHigh;
    self->_microphone = microphone ? [AVCaptureDeviceInput deviceInputWithDevice:microphone error:nil] : nil;
    if (self->_microphone && [session canAddInput:self->_microphone]) [session addInput:self->_microphone];
    if ([session canAddOutput:self->_movie]) [session addOutput:self->_movie];
    [session commitConfiguration];
    [self light];
    dispatch_async(dispatch_get_main_queue(), ^{
      [self turn];
      if ([self->_movie connectionWithMediaType:AVMediaTypeVideo].active) return [self->_movie startRecordingToOutputFileURL:[NSURL fileURLWithPath:[self newFile:@"mov"]] recordingDelegate:self];
      [self answer:self->_starting path:nil error:@"cannot record"];
      [self endMovie];
    });
  });
}
- (void)endMovie {
  AVCaptureMovieFileOutput* movie = _movie;
  _movie = nil;
  _starting = _stopping = nil;
  dispatch_async(_queue, ^{
    [self->_session beginConfiguration];
    [self->_session removeOutput:movie];
    if (self->_microphone) [self->_session removeInput:self->_microphone];
    self->_microphone = nil;
    self->_session.sessionPreset = AVCaptureSessionPresetPhoto;
    [self->_session commitConfiguration];
    [self light];
  });
}
- (void)captureOutput:(AVCaptureFileOutput*)output didStartRecordingToOutputFileAtURL:(NSURL*)url fromConnections:(NSArray*)connections {
  dispatch_async(dispatch_get_main_queue(), ^{
    [self answer:self->_starting path:nil error:nil];
    self->_starting = nil;
  });
}
- (void)captureOutput:(AVCaptureFileOutput*)output didFinishRecordingToOutputFileAtURL:(NSURL*)url fromConnections:(NSArray*)connections error:(NSError*)error {
  // an error can come with a good file
  const BOOL ok = !error || [error.userInfo[AVErrorRecordingSuccessfullyFinishedKey] boolValue];
  dispatch_async(dispatch_get_main_queue(), ^{
    [self answer:self->_starting ?: self->_stopping path:url.path error:ok ? nil : error.localizedDescription];
    [self endMovie];
  });
}

- (void)captureOutput:(AVCapturePhotoOutput*)output didFinishProcessingPhoto:(AVCapturePhoto*)photo error:(NSError*)error {
  NSString* file = [self newFile:@"jpg"];
  NSData* data = error ? nil : photo.fileDataRepresentation;
  const BOOL ok = [data writeToFile:file options:0 error:error ? nil : &error];
  NSNumber* id = @(photo.resolvedSettings.uniqueID);
  NSString* message = ok ? nil : error.localizedDescription ?: @"no photo";
  dispatch_async(dispatch_get_main_queue(), ^{
    [self answer:self->_photos[id] path:file error:message];
    [self->_photos removeObjectForKey:id];
  });
}

- (void)removed {
  _gone = YES;
  AVCaptureSession* session = _session;
  dispatch_async(_queue, ^{ [session stopRunning]; });
}
@end

@interface LNCamera : LNModule
@end

@implementation LNCamera
LN_MODULE
+ (NSString*)area { return @"camera"; }
+ (NSArray<NSString*>*)viewTypes { return @[ @"camera.view" ]; }
- (LNPlatformView<LNModuleView>*)viewOfType:(NSString*)type emit:(void (^)(NSString*, id))emit {
  LNCameraView* view = [[LNCameraView alloc] initWithFrame:CGRectZero];
  view.emit = emit;
  return view;
}
@end
