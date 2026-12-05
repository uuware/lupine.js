import { createSignal, paintPng } from 'lupine.native.core';

const toBase64 = (data: Uint8Array) => {
  let text = '';
  for (let i = 0; i < data.length; i += 1000) text += String.fromCharCode(...data.subarray(i, i + 1000));
  return btoa(text);
};

const [pictures, setPictures] = createSignal<string[]>([]);
let started = false;
/** Some pictures, painted when they are needed. */
export const usePictures = () => {
  if (!started) {
    started = true;
    Promise.all(
      ['#ff7a18,#af002d', '#36c2f0,#0b2a3c', '#34c759,#0a5c2a'].map(async (colors, i) => {
        const [a, b] = colors.split(',');
        const [w, h] = i === 1 ? [600, 400] : [400, 560];
        const png = await paintPng(w, h, 1, (ctx) => {
          const g = ctx.createLinearGradient(0, 0, w, h);
          g.addColorStop(0, a);
          g.addColorStop(1, b);
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.beginPath();
          ctx.arc(w * 0.7, h * 0.3, 50, 0, Math.PI * 2);
          ctx.fill();
          ctx.font = 'bold 120px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(String(i + 1), w / 2, h * 0.75);
        });
        return `data:image/png;base64,${toBase64(png)}`;
      })
    ).then(setPictures);
  }
  return pictures;
};
