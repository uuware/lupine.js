// What a WeChat mini program does for the parts of the api (lupine-native weapp takes name.weapp.ts before name.ts):
// drawing, fonts and audio with wx.*; the native functions are in the runtime (shells/weapp/src/calls.ts).
export * from '../shells/weapp/src/parts';
