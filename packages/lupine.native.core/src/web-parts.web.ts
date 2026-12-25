// What a browser does for the parts of the api: the web shell's, each in a page only with the part that needs it
// (withWeb of app-services.ts). Web builds take this file (name.web.ts before name.ts: lupine-build, lupine-native web);
// the native platforms, TypeScript and tests take web-parts.ts, which has none.
export { addClipboard, addFiles, addHaptics, addKeepAwake, addLinks, addOrientation, addPermission, addPick, addPrint, addSaveImage, addShare } from '../shells/web/src/api';
export { addAudio } from '../shells/web/src/audio';
export { addCanvas, addFonts } from '../shells/web/src/canvas';
export { addBiometrics, addCamera, addDeviceInfo, addGeolocation, addMediaControls, addMotion, addNetwork, addNotifications, addSecure, addSpeech, addVibrate } from '../shells/web/src/device';
export { addGl } from '../shells/web/src/gl';
export { addHtml } from '../shells/web/src/html';
export { addPicture } from '../shells/web/src/picture';
export { addWebStorage } from '../shells/web/src/web-storage';
