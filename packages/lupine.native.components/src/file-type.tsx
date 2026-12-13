// The type of a file at a glance: FileTypeIcon (a page in the color of its kind or of its brand, its extension on it)
// and fileTypeOf (the kind, the color and the icon of a file name, an address or a MIME type).
import { MaybeSignal, Style, Svg, Text, View, ViewStyle } from 'lupine.native.core';
import * as icons from 'lupine.core/icons';
import { Icon, IconName } from './icons';
import { theme } from './theme';
import { val } from './ui';

export type FileKind =
  | 'pdf' | 'document' | 'spreadsheet' | 'presentation' | 'image' | 'design' | 'video' | 'audio' | 'archive' | 'code' | 'data' | 'text' | 'font' | 'ebook' | 'executable' | 'model' | 'folder' | 'other';

export interface FileTypeInfo {
  /** the extension in lower case, '' when there is none */
  ext: string;
  kind: FileKind;
  /** the color of the brand (docx, ts, psd ...) or of the kind */
  color: string;
  icon: IconName;
}

const kindColors: Record<FileKind, string> = {
  pdf: '#e5252a', document: '#2b5797', spreadsheet: '#1f7244', presentation: '#d24625', image: '#db2777', design: '#9333ea', video: '#7c3aed',
  audio: '#0891b2', archive: '#ca8a04', code: '#475569', data: '#64748b', text: '#6b7280', font: '#334155', ebook: '#0f766e', executable: '#525252',
  model: '#ea580c', folder: '#f59e0b', other: '#8e8e93',
};
const kindIcons: Record<FileKind, IconName> = {
  pdf: icons.fileText, document: icons.fileText, spreadsheet: icons.fileSpreadsheet, presentation: icons.presentation, image: icons.fileImage, design: icons.fileImage,
  video: icons.fileVideo, audio: icons.fileAudio, archive: icons.fileArchive, code: icons.fileCode, data: icons.fileJson, text: icons.fileText, font: icons.type,
  ebook: icons.fileText, executable: icons.file, model: icons.file, folder: icons.folder, other: icons.file,
};
// kind: extensions, a color of their own after a ':'
const families: [FileKind, string][] = [
  ['pdf', 'pdf'],
  ['document', 'doc docx odt rtf pages wpd'],
  ['spreadsheet', 'xls xlsx xlsm ods numbers csv tsv'],
  ['presentation', 'ppt pptx odp key'],
  ['image', 'jpg jpeg png gif webp heic heif bmp avif tif tiff ico svg:#ffb13b raw cr2 nef'],
  ['design', 'psd:#31a8ff ai:#ff9a00 fig:#a259ff sketch:#f7b500 xd:#ff61f6 indd:#ff3366 eps afdesign'],
  ['video', 'mp4 mov avi mkv webm m4v wmv flv 3gp mpeg mpg'],
  ['audio', 'mp3 wav m4a aac flac ogg oga opus mid midi aiff wma'],
  ['archive', 'zip rar 7z tar gz tgz bz2 xz zst'],
  [
    'code',
    'js:#c9a000 mjs:#c9a000 cjs:#c9a000 jsx:#149eca ts:#3178c6 tsx:#3178c6 py:#3776ab java:#e76f00 c:#555555 h:#555555 cpp:#00599c hpp:#00599c cs:#68217a go:#00add8 rs:#ce422b ' +
      'rb:#cc342d php:#777bb4 swift:#f05138 kt:#7f52ff dart:#0175c2 html:#e34f26 htm:#e34f26 css:#1572b6 scss:#cd6799 less:#1d365d vue:#41b883 svelte:#ff3e00 ' +
      'sh:#4eaa25 bash:#4eaa25 ps1:#012456 bat sql:#e38c00 lua:#000080 r:#276dc3 m mm scala:#dc322f ex:#4b275f erl hs:#5e5086 wasm:#654ff0',
  ],
  ['data', 'json xml yaml yml toml ini env db sqlite plist lock'],
  ['text', 'txt md:#083fa1 markdown:#083fa1 log rst tex'],
  ['font', 'ttf otf woff woff2 eot'],
  ['ebook', 'epub mobi azw azw3 fb2'],
  ['executable', 'exe msi dmg pkg apk:#3ddc84 ipa:#147efb deb rpm app appimage jar'],
  ['model', 'obj stl fbx glb gltf blend:#e87d0d usdz 3ds'],
];
// what is drawn on the page when it has no extension on it
const glyphs: Record<FileKind, IconName> = {
  pdf: icons.fileText, document: icons.alignLeft, spreadsheet: icons.table, presentation: icons.presentation, image: icons.image, design: icons.image, video: icons.film,
  audio: icons.music, archive: icons.archive, code: icons.code, data: icons.braces, text: icons.alignLeft, font: icons.type, ebook: icons.bookOpen,
  executable: icons.appWindow, model: icons.box, folder: icons.folder, other: icons.file,
};
const byExt = new Map<string, [FileKind, string]>();
for (const [kind, list] of families)
  for (const item of list.split(' ')) {
    const [ext, color] = item.split(':');
    byExt.set(ext, [kind, color || kindColors[kind]]);
  }
const mimeKinds: [RegExp, FileKind][] = [
  [/^application\/pdf$/, 'pdf'], [/^image\//, 'image'], [/^video\//, 'video'], [/^audio\//, 'audio'], [/^font\//, 'font'], [/^text\/(markdown|plain)$/, 'text'],
  [/^text\/(html|css|javascript)|^application\/(javascript|typescript|x-sh)/, 'code'], [/^application\/(json|xml)|^text\/(xml|csv)/, 'data'],
  [/(zip|rar|7z|tar|gzip|compressed)/, 'archive'], [/(wordprocessing|msword|opendocument\.text|rtf)/, 'document'],
  [/(spreadsheet|ms-excel)/, 'spreadsheet'], [/(presentation|powerpoint)/, 'presentation'], [/epub/, 'ebook'],
];

/** The kind, color and icon of a file: from its name or address ('report.pdf', 'https://x/a.png?v=2'), a MIME type ('image/png') or an extension ('.docx'). */
export const fileTypeOf = (nameOrMime: string): FileTypeInfo => {
  const s = (nameOrMime || '').trim();
  const info = (ext: string, kind: FileKind, color = kindColors[kind]): FileTypeInfo => ({ ext, kind, color, icon: kindIcons[kind] });
  if (/\/$/.test(s)) return info('', 'folder');
  // a MIME type ('image/png', 'application/vnd.ms-excel')
  if (/^(application|image|video|audio|text|font|model)\/[a-z0-9.+-]+$/i.test(s)) {
    const mime = s.toLowerCase();
    const sub = mime.split('/')[1].replace(/^x-/, '');
    const kind = mimeKinds.find(([re]) => re.test(mime))?.[1] ?? 'other';
    const own = byExt.get(sub);
    // audio/mpeg is no video: the main type wins over a name that is also an extension
    if (own && (kind === 'other' || own[0] === kind)) return info(sub, own[0], own[1]);
    return info('', kind);
  }
  const last = s.split('?')[0].split('#')[0].split(/[\\/]/).pop() || '';
  const ext = (last.includes('.') ? last.split('.').pop() || '' : '').toLowerCase();
  const own = byExt.get(ext);
  return own ? info(ext, own[0], own[1]) : info(ext, 'other');
};

const sizes = { small: 24, medium: 36, large: 48, xlarge: 64 };
export interface FileTypeIconProps {
  /** a file name, an address, a MIME type or an extension */
  name: MaybeSignal<string>;
  /** soft (a light page, the extension on a band; the default), solid (a page in the color), outline, mono (in the gray of the text) */
  variant?: 'soft' | 'solid' | 'outline' | 'mono';
  /** the height: small 24, medium 36 (default), large 48, xlarge 64, or a number */
  size?: keyof typeof sizes | number;
  /** the extension on it (default true from 28 high); false: the icon of its kind */
  label?: boolean;
  /** another color than that of its kind */
  color?: MaybeSignal<string>;
  style?: Style<ViewStyle>;
  testID?: string;
}

/** A page with a folded corner in the color of the file's kind (or brand), its extension on it: lists of files, attachments, uploads. */
export const FileTypeIcon = (p: FileTypeIconProps) => {
  const h = typeof p.size === 'number' ? p.size : sizes[p.size ?? 'medium'];
  const w = Math.round(h * 0.8);
  const variant = p.variant ?? 'soft';
  const info = () => fileTypeOf(val(p.name));
  const color = () => (variant === 'mono' ? theme().c.textSecondary : p.color !== undefined ? val(p.color) : info().color);
  const showLabel = () => (p.label ?? h >= 28) && info().ext.length > 0 && info().kind !== 'folder';
  // the page in a box of 32 x 40, with room for the line around it
  const page = 'M4 0.75H21L31.25 11V36Q31.25 39.25 28 39.25H4Q0.75 39.25 0.75 36V4Q0.75 0.75 4 0.75Z';
  const fold = 'M21 0.75V7.5Q21 11 24.5 11H31.25';
  const markup = () => {
    const c = color();
    const bg = theme().c.bg;
    const fill = variant === 'solid' ? c : variant === 'soft' ? `${c}1f` : bg;
    const foldFill = variant === 'solid' ? '#ffffff' : `${c}55`;
    const foldOpacity = variant === 'solid' ? 0.45 : 1;
    const line = variant === 'solid' ? 'none' : c;
    return (
      `<svg viewBox="0 0 32 40" xmlns="http://www.w3.org/2000/svg"><path d="${page}" fill="${fill}" stroke="${line}" stroke-width="${variant === 'soft' ? 1 : 1.5}"/>` +
      `<path d="${fold}" fill="${foldFill}" fill-opacity="${foldOpacity}" stroke="${line}" stroke-width="${variant === 'soft' ? 1 : 1.5}" stroke-linejoin="round"/></svg>`
    );
  };
  const font = Math.max(7, Math.round(h * 0.21));
  const ext = () => {
    const e = info().ext.toUpperCase();
    return e.length > 4 ? e.slice(0, 4) : e;
  };
  return (
    <View testID={p.testID} style={{ width: w, height: h, ...p.style }}>
      <Svg markup={markup} style={{ position: 'absolute', left: 0, top: 0, width: w, height: h }} />
      {() =>
        showLabel() ? (
          variant === 'soft' ? (
            <View pointerEvents='none' style={{ position: 'absolute', left: -Math.round(w * 0.14), bottom: Math.round(h * 0.16), paddingHorizontal: Math.max(2, Math.round(h * 0.06)), borderRadius: Math.max(2, Math.round(h * 0.06)), backgroundColor: color }}>
              <Text testID={p.testID && `${p.testID}-ext`} numberOfLines={1} style={{ fontSize: font, lineHeight: Math.round(font * 1.3), fontWeight: '700', color: '#ffffff' }}>{ext}</Text>
            </View>
          ) : (
            <View pointerEvents='none' style={{ position: 'absolute', left: 0, right: 0, bottom: Math.round(h * 0.14), alignItems: 'center' }}>
              <Text testID={p.testID && `${p.testID}-ext`} numberOfLines={1} style={{ fontSize: font, fontWeight: '700', color: variant === 'solid' ? '#ffffff' : color }}>{ext}</Text>
            </View>
          )
        ) : (
          <View pointerEvents='none' style={{ position: 'absolute', left: 0, right: 0, top: Math.round(h * 0.3), alignItems: 'center' }}>
            <Icon name={() => glyphs[info().kind]} size={Math.round(h * 0.42)} color={variant === 'solid' ? '#ffffff' : color} />
          </View>
        )
      }
    </View>
  );
};
