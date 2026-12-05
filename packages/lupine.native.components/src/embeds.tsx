import { MaybeSignal, Style, View, ViewStyle, WebView } from 'lupine.native.core';
import { col } from './theme';
import { val } from './ui';

// Pages of other sites in an app: a video of YouTube, a map of OpenStreetMap. On the web an iframe, elsewhere a WebView.

/** the video, the list and the start (seconds) of an address of YouTube, or of a video id */
export const parseYouTube = (urlOrId: string): { videoId: string; list: string; start: string } => {
  const text = (urlOrId || '').trim();
  if (/^[\w-]{11}$/.test(text)) return { videoId: text, list: '', start: '' };
  let videoId = '';
  let list = '';
  let start = '';
  const m = /^https?:\/\/(?:www\.|m\.)?(youtube\.com|youtube-nocookie\.com|youtu\.be)(\/[^?#]*)?(?:\?([^#]*))?/.exec(text);
  if (m) {
    const params = Object.fromEntries((m[3] || '').split('&').filter(Boolean).map((kv) => kv.split('=').map(decodeURIComponent)));
    const path = m[2] || '';
    if (m[1] === 'youtu.be') videoId = path.slice(1);
    else if (path === '/watch') videoId = params.v || '';
    else if (/^\/(embed|v|shorts|live)\//.test(path)) videoId = path.split('/')[2] || '';
    list = params.list || '';
    start = params.t || params.start || '';
  }
  if (start && isNaN(Number(start))) {
    const t = /(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/.exec(start);
    const seconds = t ? Number(t[1] || 0) * 3600 + Number(t[2] || 0) * 60 + Number(t[3] || 0) : 0;
    start = seconds ? String(seconds) : '';
  }
  return { videoId, list, start };
};

export interface YouTubeOptions {
  autoplay?: boolean;
  controls?: boolean;
  loop?: boolean;
  muted?: boolean;
}
/** the address of the player of a video (or a list); '' when it isn't one */
export const youTubeEmbedUrl = (urlOrId: string, o: YouTubeOptions = {}) => {
  const { videoId, list, start } = parseYouTube(urlOrId);
  if (!videoId && !list) return '';
  const q = [`autoplay=${o.autoplay ? 1 : 0}`, 'playsinline=1', 'rel=0', 'modestbranding=1'];
  if (o.controls === false) q.push('controls=0');
  if (o.loop && videoId) q.push('loop=1', `playlist=${videoId}`);
  if (o.muted) q.push('mute=1');
  if (list) q.push(`list=${encodeURIComponent(list)}`);
  if (start) q.push(`start=${start}`);
  return `https://www.youtube.com/embed/${videoId}?${q.join('&')}`;
};

/** A video of YouTube: an address (watch, youtu.be, shorts, embed, with list and t) or a video id; 16:9 */
export const YouTubePlayer = (p: YouTubeOptions & { src: MaybeSignal<string>; style?: Style<ViewStyle>; testID?: string }) => (
  <View testID={p.testID} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 8, overflow: 'hidden', backgroundColor: '#000000', ...p.style }}>
    <WebView testID={p.testID && `${p.testID}-page`} src={() => youTubeEmbedUrl(val(p.src), p)} style={{ flex: 1 }} />
  </View>
);

/** the address of the map of OpenStreetMap around a place (zoom 1-19, a marker at the place) */
export const osmEmbedUrl = (lat: number, lng: number, zoom = 13, marker = true) => {
  const dLng = 360 / 2 ** Math.max(1, Math.min(19, zoom));
  const dLat = dLng * Math.max(0.2, Math.cos((lat * Math.PI) / 180)) * 0.6;
  const box = [lng - dLng, lat - dLat, lng + dLng, lat + dLat].map((v) => v.toFixed(5)).join(',');
  return `https://www.openstreetmap.org/export/embed.html?bbox=${box}&layer=mapnik${marker ? `&marker=${lat},${lng}` : ''}`;
};

/** A map of OpenStreetMap around a place; height default 300 */
export const MapView = (p: { lat: MaybeSignal<number>; lng: MaybeSignal<number>; zoom?: MaybeSignal<number>; marker?: boolean; height?: number; style?: Style<ViewStyle>; testID?: string }) => (
  <View testID={p.testID} style={{ width: '100%', height: p.height ?? 300, borderRadius: 8, overflow: 'hidden', backgroundColor: col('bgSecondary'), ...p.style }}>
    <WebView testID={p.testID && `${p.testID}-page`} src={() => osmEmbedUrl(val(p.lat), val(p.lng), val(p.zoom ?? 13), p.marker !== false)} style={{ flex: 1 }} />
  </View>
);
