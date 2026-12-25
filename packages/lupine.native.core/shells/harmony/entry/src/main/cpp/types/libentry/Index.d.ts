// harmony_host.cpp
export const start: (content: Object, resources: Object, documents: string, cache: string, language: string, density: number, bridge: Object) => void;
export const window: (width: number, height: number, top: number, right: number, bottom: number, left: number, dark: boolean) => void;
export const back: () => boolean;
export const app: (name: string, value: string) => void;
export const webEvent: (id: number, name: string, value: string | ArrayBuffer) => void;
export const reply: (call: number, ok: boolean, value: string | number | boolean | ArrayBuffer | null | Object) => void;
export const picture: (name: string, jpeg: ArrayBuffer | null, why?: string) => void;
