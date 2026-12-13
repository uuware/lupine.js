import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { bindRequestContext, renderComponentAsync } from '../core';
import { Icon, IconStack } from './icon';
import { baseThemes, darkThemes, lightThemes } from '../styles/themes';

const context: any = { globalStyles: new Map(), globalStyleIds: new Map(), metaData: {} };
bindRequestContext(() => context);
const render = async (vnode: any) => {
  const props: any = { children: vnode };
  await renderComponentAsync('Fragment', props);
  return props._html.join('');
};

describe('Icon and the themes in lupine.web', () => {
  it('Icon: an svg with the path of the icon', async () => {
    const html = await render(Icon({ name: { mine: 'M4 4L20 20' }, size: 20, class: 'big' }));
    assert.match(html, /<svg[^>]*class="ln-icon big"/);
    assert.match(html, /width="20px"/);
    assert.match(html, /fill="none"/);
    assert.match(html, /<path d="M4 4L20 20"/);
  });
  it('fill: a negative, the outline filled and the lines inside it taken away by a mask', async () => {
    const ring = 'M3 12C3 7.029 7.029 3 12 3C16.971 3 21 7.029 21 12C21 16.971 16.971 21 12 21C7.029 21 3 16.971 3 12Z';
    const html = await render(Icon({ name: { plus: ring + 'M12 8L12 16M8 12L16 12' }, fill: true }));
    const id = html.match(/<mask id="(lim[^"]+)"/)![1];
    assert.match(html, /<mask[^>]*>.*<path d="M12 8L12 16M8 12L16 12" stroke="black"/);
    assert.match(html, new RegExp(`<g mask="url\\(#${id}\\)"><path d="${ring}" fill="currentColor" stroke="none"`));
    // no outline: in a circle
    assert.match(await render(Icon({ name: { line: 'M4 4L20 20' }, fill: true })), /<path d="M12 1C[^"]*" fill="currentColor"/);
  });
  it('the looks: size by name, line, two tones, mirrored, turned, a gradient, a glow', async () => {
    const icon = { mine: 'M4 4L20 20' };
    let html = await render(Icon({ name: icon, size: 'lg', strokeWidth: 'thin', duotone: true, flipH: true, rotate: 90 }));
    assert.match(html, /width="28px"/);
    assert.match(html, /stroke-width="1.5"/);
    assert.match(html, /fill-opacity="0.25"/);
    assert.match(html, /transform="translate\(24 0\) scale\(-1 1\)"/);
    assert.match(html, /rotate:90deg/);
    html = await render(Icon({ name: icon, gradient: ['#ff0000', '#0000ff'], glow: true }));
    assert.match(html, /<linearGradient id="(lig[^"]+)"[^>]*>.*stop-color="#ff0000".*stop-color="#0000ff"/);
    assert.match(html, /stroke="url\(#lig[^)]+\)"/);
    assert.match(html, /drop-shadow/);
  });
  it('moving: a class and the timing; the styles once, without motion when less is asked for', async () => {
    const html = await render(Icon({ name: { mine: 'M4 4L20 20' }, animation: 'spin', duration: 800, iterations: 3, reverse: true }));
    assert.match(html, /class="ln-icon ln-icon-move ln-icon-spin ln-icon-reverse"/);
    assert.match(html, /--ln-icon-duration:800ms/);
    assert.match(html, /--ln-icon-iterations:3/);
    const css = JSON.stringify([...context.globalStyles.values()]);
    assert.match(css, /ln-icon-spin/);
    assert.match(css, /prefers-reduced-motion/);
  });
  it('a frame, a badge (99+, a dot), rays, a stack', async () => {
    let html = await render(Icon({ name: { mine: 'M4 4L20 20' }, size: 20, frame: 'circle', badge: 120 }));
    assert.match(html, /<span class="ln-icon-box ln-icon-frame"[^>]*border-radius:50%/);
    assert.match(html, /<span class="ln-icon-badge">99\+<\/span>/);
    html = await render(Icon({ name: { mine: 'M4 4L20 20' }, badge: true }));
    assert.match(html, /ln-icon-badge ln-icon-dot/);
    html = await render(Icon({ name: { mine: 'M4 4L20 20' }, badge: 0 }));
    assert.doesNotMatch(html, /ln-icon-badge/);
    html = await render(Icon({ name: { mine: 'M4 4L20 20' }, animation: 'rays' }));
    assert.match(html, /ln-icon-rays-svg/);
    assert.equal((html.match(/<line /g) || []).length, 8);
    html = await render(IconStack({ size: 24, layers: [{ name: { a: 'M1 1' } }, { name: { b: 'M2 2' }, size: 10, place: 'bottom-right' }] }));
    assert.match(html, /class="ln-icon-stack"/);
    assert.match(html, /right:0/);
    assert.equal((html.match(/<svg /g) || []).length, 2);
  });
  it('the themes have the variables of light and dark', () => {
    assert.equal(baseThemes.light, lightThemes);
    assert.equal(baseThemes.dark, darkThemes);
    assert.ok(lightThemes['--primary-color'] && darkThemes['--primary-bg-color']);
    assert.notEqual(lightThemes['--primary-bg-color'], darkThemes['--primary-bg-color']);
  });
});
