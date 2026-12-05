import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { osmEmbedUrl, parseYouTube, youTubeEmbedUrl } from './embeds';

describe('embeds', () => {
  it('addresses of YouTube', () => {
    assert.deepEqual(parseYouTube('dQw4w9WgXcQ'), { videoId: 'dQw4w9WgXcQ', list: '', start: '' });
    assert.equal(parseYouTube('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m5s').start, '65');
    assert.equal(parseYouTube('https://youtu.be/dQw4w9WgXcQ?t=42').videoId, 'dQw4w9WgXcQ');
    assert.equal(parseYouTube('https://www.youtube.com/shorts/dQw4w9WgXcQ').videoId, 'dQw4w9WgXcQ');
    assert.equal(parseYouTube('https://www.youtube.com/embed/dQw4w9WgXcQ?list=PL1').list, 'PL1');
    assert.equal(youTubeEmbedUrl('not a video'), '');
    assert.equal(youTubeEmbedUrl('dQw4w9WgXcQ', { loop: true, muted: true }), 'https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=0&playsinline=1&rel=0&modestbranding=1&loop=1&playlist=dQw4w9WgXcQ&mute=1');
  });
  it('a map of OpenStreetMap', () => {
    const url = osmEmbedUrl(35.6762, 139.6503, 13);
    assert.match(url, /^https:\/\/www\.openstreetmap\.org\/export\/embed\.html\?bbox=139\.6063\d*,35\.6/);
    assert.ok(url.endsWith('&layer=mapnik&marker=35.6762,139.6503'));
  });
});
