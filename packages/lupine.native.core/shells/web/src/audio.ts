// The audio of lupine.native.core/audio.ts in a browser: Web Audio, the microphone (src/web-parts.web.ts).
import { addServices } from 'lupine.native.core/services';
import { read } from './files';
import { addDefaults, emit } from './services';

let recording: { stop(): void } | null = null;

export const addAudio = () => {
  // (not on the server)
  if (typeof window === 'object')
    addServices({
      createAudioContext: () => new AudioContext(),
      createOfflineAudioContext: (channels: number, length: number, rate: number) => new OfflineAudioContext(channels, length, rate),
    });
  addDefaults({
    'audio.decodeFile': async (context: AudioContext, path) => context.decodeAudioData((await read(path)).slice(0)),
    'audio.record': async (rate, size) => {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const context = new AudioContext({ sampleRate: rate });
      const code = `registerProcessor('tap',class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(${size});this.n=0}process(i){const d=i[0][0];if(d)for(let k=0;k<d.length;k++){this.b[this.n++]=d[k];if(this.n===this.b.length){this.port.postMessage(this.b.slice());this.n=0}}return true}})`;
      await context.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
      const node = new AudioWorkletNode(context, 'tap');
      node.port.onmessage = (e) => emit('mic', e.data.buffer);
      context.createMediaStreamSource(stream).connect(node);
      recording = {
        stop: () => {
          stream.getTracks().forEach((t) => t.stop());
          context.close();
        },
      };
    },
    'audio.stopRecording': async () => {
      recording?.stop();
      recording = null;
    },
  });
};
