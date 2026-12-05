import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { bindRequestContext, renderComponentAsync } from '../core';
import { Icon } from './icon';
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
    const html = await render(Icon({ name: { mine: 'M4 4L20 20' }, size: 20, class: 'big', fill: true }));
    assert.match(html, /<svg[^>]*class="ln-icon big"/);
    assert.match(html, /width="20px"/);
    assert.match(html, /fill="currentColor"/);
    assert.match(html, /<path d="M4 4L20 20"/);
  });
  it('the themes have the variables of light and dark', () => {
    assert.equal(baseThemes.light, lightThemes);
    assert.equal(baseThemes.dark, darkThemes);
    assert.ok(lightThemes['--primary-color'] && darkThemes['--primary-bg-color']);
    assert.notEqual(lightThemes['--primary-bg-color'], darkThemes['--primary-bg-color']);
  });
});
