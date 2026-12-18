---
title: Media and documents
---

# Media and documents

## Pictures

```tsx
import { Image, View } from 'lupine.native.core';
import { openImages, Zoomable } from 'lupine.native.components';

const photos = ['https://example.com/1.jpg', 'https://example.com/2.jpg', 'https://example.com/3.jpg'];

export const Gallery = () => (
  <View style={{ gap: 8 }}>
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {photos.map((src, index) => (
        <Image src={src} onPress={() => openImages({ images: photos, index })} style={{ width: 100, height: 100 }} />
      ))}
    </View>
    <View style={{ width: 240, height: 240, overflow: 'hidden' }}>
      <Zoomable max={4}>
        <Image src={photos[0]} style={{ width: 240, height: 240 }} />
      </Zoomable>
    </View>
  </View>
);
```

`openImages({ images, index?, onIndex?, onLongPress? })` shows pictures in full size: swipe from one to the next, pinch or double tap to zoom, pull down to close. `Zoomable` makes anything zoomable where it is (pinch, double tap, move); `max` (default 4), `onZoom(zoomed)` (e.g. to stop a pager around it meanwhile), `onLongPress`.

<img src="/lupine.js/assets/doc/demo/pictures.png" width="300" alt="openImages, Zoomable">

A picture with its states:

```tsx
import { ScrollView, View } from 'lupine.native.core';
import { lazyPictures, Picture } from 'lupine.native.components';

const photos = ['https://example.com/1.jpg', 'https://example.com/2.jpg', 'https://example.com/3.jpg'];

export const Album = () => (
  <ScrollView onScroll={lazyPictures} style={{ flex: 1 }}>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {photos.map((src, index) => (
        <Picture src={src} width={120} aspectRatio={4 / 3} radius={10} lazy preview={photos} index={index} />
      ))}
      <Picture src='https://example.com/me.jpg' width={72} round placeholder='icon' preview />
    </View>
  </ScrollView>
);
```

`Picture` is an `Image` that shows a placeholder while it loads, fades in when it is there, and shows a broken picture that can be pressed to try again when it fails.

| Prop | Meaning |
| --- | --- |
| `src` | the address (may be a signal) |
| `width` `height` `aspectRatio` | a size, or a width and `aspectRatio` (width / height); without a width it is as wide as there is room |
| `resizeMode` | `'cover'` (default), `'contain'`, `'stretch'`, `'center'` |
| `radius` `round` `background` | the corners, a circle, the color behind it while there is no picture |
| `placeholder` | `'skeleton'` (default), `'icon'`, `'none'`, or anything |
| `fade` | ms of the fade (250); 0: none |
| `lazy` `margin` `root` | it is loaded when it comes within `margin` px (300) of the window; inside a scroll view that is smaller than the window, `root` (its handle, or a function that returns it) makes it also wait until it comes near what is visible of that scroll view |
| `retry` | the broken picture can be pressed for another try (default true) |
| `preview` `index` | a press shows it in full size; with a list of addresses, all of them to swipe through, this one at `index` |
| `onPress` `onLoad({ width, height })` `onError(message)` | a press of the loaded picture (instead of `preview`), it is there, it failed |
| `headers` | headers of the request |

Lazy pictures look every 300 ms whether they have come near the window; `lazyPictures` as the `onScroll` of the scroll view makes them look at once.

## Picture grids, parts made later

```tsx
import { ScrollView, View } from 'lupine.native.core';
import { ImageList, LazyLoad, lazyLoads, T } from 'lupine.native.components';

const photos = ['https://example.com/1.jpg', 'https://example.com/2.jpg', 'https://example.com/3.jpg'];

export const Trip = () => (
  <ScrollView onScroll={lazyLoads} style={{ flex: 1 }}>
    <ImageList images={photos} columns={3} gap={4} radius={6} />
    <ImageList images={[{ src: photos[0], caption: 'River' }, { src: photos[1], caption: 'Canyon' }]} minWidth={110} aspectRatio={4 / 3} captions='over' lazy />
    <LazyLoad height={300} onShow={() => console.log('shown')} placeholder={<View style={{ flex: 1, backgroundColor: '#eeeeee' }} />}>
      <T>Made when it comes near the window</T>
    </LazyLoad>
  </ScrollView>
);
```

`ImageList` is a grid of `Picture`s; a press shows them in full size, to swipe through. Props: `images` (addresses, or `{ src, caption }`), `columns` (a number), or as many as fit `minWidth` (100); `gap` (4), `aspectRatio` (1: square), `radius`, `captions` (`'below'` default, or `'over'` the bottom of the picture), `preview` (`false`: no full size), `onPress(index)` (instead of it), `lazy`, `root`, `style`.

`LazyLoad` makes what is in it only when it comes within `margin` px (300) of the window; until then it is a `placeholder` of `height` (120). `onShow` is called once it is made. `root` as with pictures. Like lazy pictures they look every 300 ms; `lazyLoads` as the `onScroll` of the scroll view makes both look at once.

## Before and after

```tsx
import { createSignal } from 'lupine.native.core';
import { CompareSlider } from 'lupine.native.components';

export const Retouch = () => {
  const [at, setAt] = createSignal(0.5);
  return <CompareSlider before='https://example.com/old.jpg' after='https://example.com/new.jpg' value={at} onChange={setAt} />;
};
```

`CompareSlider` lays two pictures over each other with a line to drag between them: `before` on the left (on top with `vertical`), `after` on the right. They are addresses or anything else. Also `value` (where the line is, 0 to 1; default 0.5), `onChange`, `labels` (the words in the corners, default Before and After; `false`: none), `aspectRatio` (4 / 3 when there is no height), `style`.

## Uploads

```tsx
import { createSignal } from 'lupine.native.core';
import { formUpload, Toast, Upload, UploadFile } from 'lupine.native.components';

export const Attachments = (p: { token: string }) => {
  const [photos, setPhotos] = createSignal<readonly UploadFile[]>([]);
  const [docs, setDocs] = createSignal<readonly UploadFile[]>([]);
  const upload = formUpload('https://example.com/api/upload', { headers: { Authorization: `Bearer ${p.token}` } });
  return (
    <>
      <Upload value={photos} onChange={setPhotos} upload={upload} max={9} maxSize={10_000_000} onReject={(items) => Toast.warning(`${items.length} not taken`)} />
      <Upload accept='files' types='application/pdf' value={docs} onChange={setDocs} upload={upload} max={4} />
    </>
  );
};
```

`Upload` chooses photos (a grid of thumbnails) or, with `accept='files'`, files (a list). Each one shows its progress while it is sent, an x to remove it and "Try again" when it has failed; a photo is shown in full size when pressed.

| Prop | Meaning |
| --- | --- |
| `value` `onChange` | the files: a signal that you keep with `onChange`, or those to start with |
| `upload(file, onProgress, signal)` | sends a file; `onProgress(0..1)`; what it returns is kept as `url`. Without it a file is done at once |
| `accept` | `'images'` (default, the photos of the system) or `'files'` (with `types`, such as `'application/pdf,audio/*'`) |
| `multiple` `camera` | more than one at a time (default true); the camera instead of the photos |
| `max` `maxSize` | how many at most (the button goes when there are as many), bytes at most |
| `onReject(items)` | files that weren't taken: `{ name, reason }`, `reason` is `'max'`, `'size'` or `'type'` |
| `drop` | files dropped on it are added (macOS and Windows; default true) |
| `onPreview(file, index)` | a press on a photo, instead of showing it in full size |
| `size` `label` `icon` `disabled` | the side of a thumbnail (84), the text and icon of the button |
| `ref(handle)` | `add(items)` (as if they were chosen), `pick()`, `remove(id)`, `retry(id)`, `files()` |

An `UploadFile` is `{ id, name, uri, size?, status, progress, url?, error? }`; `status` is `'uploading'`, `'done'` or `'error'`. `formUpload(url, { field?, data?, headers?, method?, result? })` makes an `upload` that posts the file as `multipart/form-data` (the field `file`, and `data` as more fields) and keeps the `url` of the JSON answer, or what `result(response)` returns. The fetch of lupine.native.core doesn't tell how far it is, so its progress goes from 0 to 1 when the answer comes.

<img src="/lupine.js/assets/doc/demo/upload.png" width="320" alt="Upload">

## Files and attachments

```tsx
import { View } from 'lupine.native.core';
import { Attachment, AttachmentList, FileTypeIcon, fileTypeOf } from 'lupine.native.components';

export const Files = () => (
  <View style={{ gap: 12 }}>
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <FileTypeIcon name='report.pdf' />
      <FileTypeIcon name='budget.xlsx' variant='solid' />
      <FileTypeIcon name='video/mp4' size='large' />
      <FileTypeIcon name='photos/' variant='outline' />
    </View>
    <Attachment name='contract.pdf' size={248000} status='uploading' progress={0.4} onRemove={() => {}} />
    <Attachment name='notes.docx' status='error' error='No connection' onRetry={() => {}} />
    <AttachmentList variant='chip' items={[{ name: 'a.png', uri: 'https://example.com/a.png' }, { name: 'b.zip', size: 12000 }]} onRemove={(item) => console.log(item.name)} />
  </View>
);

fileTypeOf('song.mp3'); // { ext: 'mp3', kind: 'audio', color: '#…', icon: … }
```

| Name | Props |
| --- | --- |
| `FileTypeIcon` | a page with the extension and the color of its kind: `name` (a file name, an address, a MIME type, an extension, or a folder that ends with `/`), `variant` (`'soft'` default, `'solid'`, `'outline'`, `'mono'`), `size` (`'small'` 24, `'medium'` 36, `'large'` 48, `'xlarge'` 64 or a number), `label` (the extension on it; `false`: the icon of its kind), `color` |
| `Attachment` | a file in a message or a form: `name`, `size` (bytes), `uri` (a picture of it for images), `status` (`'idle'`, `'uploading'`, `'done'`, `'error'`), `progress`, `error`, `variant` (`'row'` default, `'chip'`, `'tile'`), `onPress`, `onRemove` (an x), `onRetry` (when it failed) |
| `AttachmentList` | attachments in a column (`row`) or a line that scrolls sideways (`chip`, `tile`): `items` (the props of `Attachment`), `variant`, `onPress`, `onRemove`, `onRetry` (each with the item), `wrap` (chips in several lines) |

`fileTypeOf(nameOrMime)` returns `{ ext, kind, color, icon }`; `kind` is `'pdf'`, `'document'`, `'spreadsheet'`, `'presentation'`, `'image'`, `'design'`, `'video'`, `'audio'`, `'archive'`, `'code'`, `'data'`, `'text'`, `'font'`, `'ebook'`, `'executable'`, `'model'`, `'folder'` or `'other'`.

<img src="/lupine.js/assets/doc/demo/filetype.png" width="300" alt="FileTypeIcon"> <img src="/lupine.js/assets/doc/demo/attachment.png" width="300" alt="Attachment">

## Long pages and lists

```tsx
import { ScrollView, View } from 'lupine.native.core';
import { Avatar, BackTop, BackTopScrollView, createBackTop, groupByLetter, IndexedList, T } from 'lupine.native.components';

const rows = () => Array.from({ length: 100 }, (_, i) => <T style={{ padding: 12 }}>{`Row ${i + 1}`}</T>);
const names = ['Ada Lovelace', 'Alan Turing', 'Émile Borel', 'Grace Hopper', '9 Lives Café'];

export const Long = () => {
  const top = createBackTop({ visibleAfter: 200 });
  return (
    <View style={{ flex: 1 }}>
      <ScrollView ref={top.ref} onScroll={top.onScroll} style={{ flex: 1 }}>{rows()}</ScrollView>
      <BackTop control={top} />
    </View>
  );
};

export const Short = () => <BackTopScrollView style={{ flex: 1 }} insetBottom>{rows()}</BackTopScrollView>;

export const Contacts = () => (
  <IndexedList sections={groupByLetter(names, (name) => name)} itemHeight={52} style={{ flex: 1 }}>
    {(name: string) => (
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16 }}>
        <Avatar name={name} color='auto' size='sm' />
        <T>{name}</T>
      </View>
    )}
  </IndexedList>
);
```

| Name | Meaning |
| --- | --- |
| `createBackTop({ visibleAfter? })` | connects a scroll view (`ref` and `onScroll`; a `VirtualList` takes them too) with a `BackTop`; also `visible()`, `y()`, `toTop(animated?)` |
| `BackTop` | a round button at the bottom right of the view around the scroll view; it comes after `visibleAfter` px (400) and scrolls back to the top: `control`, `right`, `bottom` (16), `size` (44), `icon`, `color`, `background`, `onPress` |
| `BackTopScrollView` | both in one: the props of a `ScrollView`, `visibleAfter`, `backTop` (props of the button, or `false`), `insetBottom` (above the bottom inset of the screen). Its style is that of the view around, so give it a height (`flex: 1`) |
| `IndexedList` | a `SectionList` of rows of one height (`itemHeight`) with an `IndexBar` at the right: `sections`, `titleHeight` (28), `title(section)`, `indexBar` (`false`: without), `onSection(key)`, `ref` (`scrollToSection(key)`, `scrollTo`), and the props of a `VirtualList` |
| `IndexBar` | the letters alone: `letters`, `current` (marked), `onSelect(letter, index)`, `bubble` (default true), `letterHeight` (16 at most), `color` |
| `groupByLetter(items, nameOf, keyOf?)` | the sections `{ key, title?, items }`: A to Z without accents (É is E), then `#`; `keyOf(name)` gives keys of your own |

A letter of the bar is pressed, or the finger moves over the letters: the list goes to that part, and a bubble shows the letter meanwhile. The bar marks the part at the top.

## Markdown and HTML

```tsx
import { Html, Markdown } from 'lupine.native.components/markdown';

const text = `# Hello

- **bold** and *italic*
- [a link](https://example.com)
- [x] done

| Name | Value |
| --- | --- |
| a | 1 |`;

export const Article = () => (
  <>
    <Markdown text={text} fontSize={16} onLink={(url) => console.log(url)} />
    <Html html='<p>Text with <b>bold</b> parts</p>' />
  </>
);
```

`Markdown` shows headings, lists, tasks, bold, italic, links, inline code and code blocks (in colors, by `CodeBlock`), pictures, quotes and tables with the controls of the platform. HTML in the text is understood too: `<img>` with its `width` (`200`, `50%`; at most the width of the text), several pictures in a line or in the cells of a table side by side, `<b>`, `<i>`, `<a>`, `<sub>` (a smaller note), `<br>`, and blocks such as `<table>` or `<div>` (until an empty line). `Html` shows what texts are made of; styles and scripts are ignored. Both take `fontSize`, `onLink` (default: `openURL`), `image(src)` (the address of a picture in the text) and `style`. `parseMarkdown` and `parseHtml` return the blocks without views; a picture inside a line is a span with `image` (`src`, `alt`, `width`), a picture alone a block `image`.

## Code

```tsx
import { CodeBlock, tokenize } from 'lupine.native.components';

const source = `const [count, setCount] = createSignal(0);`;

export const Example = () => <CodeBlock language='ts' code={source} lineNumbers />;

const tokens = tokenize(source, 'ts'); // [{ type: 'keyword', text: 'const' }, { type: 'plain', text: ' ' }, ...]
```

`CodeBlock` shows code in colors and scrolls sideways when a line is long. Props: `code`, `language` (`ts`, `tsx`, `js`, `json`, `css`, `html`, `xml`, `bash`, `sh`, `python` …; others are shown without colors), `lineNumbers`, `copy` (a copy button, default true), `fontSize`, `colors` (other colors for some kinds of tokens), `style`. The colors follow the light or dark theme (`codeColors()`). `tokenize(code, language)` splits code into tokens (`keyword`, `string`, `number`, `comment`, `function`, `type`, `tag`, `attr`, `property`, `operator`, `punct`, `variable`, `plain`) that together are the code again.

<img src="/lupine.js/assets/doc/demo/code-block.png" width="300" alt="CodeBlock">

A diff or a part to look at: `diff` colors the lines that begin with `+` and `-`, `highlightLines={[2, 3]}` marks lines (from 1), `title` puts a bar with the file name and its icon above it.

```tsx
<CodeBlock title='src/pickers.tsx' language='ts' diff lineNumbers code={'-const first = 0;\n+const first = p.firstDay ?? 1;'} />
<CodeBlock language='tsx' highlightLines={[2]} code={source} />
```

`codeMarks(code, diff, highlight)` returns the marked lines as `[index, 'add' | 'del' | 'mark']`.

<img src="/lupine.js/assets/doc/demo/codediff.png" width="300" alt="CodeBlock diff">

## QR codes and bar codes

```tsx
import { Barcode, encodeQR, qrPath, QRCode } from 'lupine.native.components/qrcode';

export const Codes = () => (
  <>
    <QRCode value='https://example.com' size={180} ecLevel='M' radius={0.3} />
    <Barcode value='ABC-12345' height={60} text />
  </>
);

const qr = encodeQR('Hello'); // to paint it yourself: qr.size, qr.isDark(x, y)
const svgPath = qrPath(qr, 4); // one SVG path, with a quiet zone of 4 modules
```

`QRCode`: `value`, `size` (without it as wide as its parent), `ecLevel` (`'L'`, `'M'`, `'Q'`, `'H'`), `margin` (quiet zone, in modules), `radius` (0 to 0.5: round modules), `color`, `background`. It stays dark on light on dark pages, as scanners want. `Barcode` is Code 128: `value`, `height`, `module` (width of the thinnest bar), `text` (the value below), `color`, `background`. `encodeQR(text, { ecLevel?, minVersion?, maxVersion?, mask?, mode? })` and `code128(text)` (bars) / `code128Values(text)` (symbol values) are the encoders.

To scan codes see [Camera and video](../native/camera-video).

<img src="/lupine.js/assets/doc/demo/codes.png" width="300" alt="QRCode, Barcode">

## Sound

```tsx
import { AudioPlayer, createAudioPlayback, MediaControls } from 'lupine.native.components';

export const Lesson = () => <AudioPlayer src='sounds/lesson-1.mp3' title='Lesson 1' subtitle='Scales' />;

export const OwnPlayer = () => {
  const sound = createAudioPlayback({ src: 'sounds/lesson-1.mp3', loop: true });
  return (
    <MediaControls
      playing={sound.playing}
      position={sound.position}
      duration={sound.duration}
      muted={sound.muted}
      loading={sound.loading}
      onPlay={sound.play}
      onPause={sound.pause}
      onSeek={sound.seek}
      onMute={sound.setMuted}
    />
  );
};
```

| Name | Meaning |
| --- | --- |
| `AudioPlayer` | a sound with a `title`, a `subtitle` (an artist) and its controls: `src` (a bundled or local file) or `data` (the bytes), `loop`, `autoPlay`, `onEnd`, `color`, `style` |
| `createAudioPlayback({ src?, data?, volume?, loop?, onEnd? })` | plays a sound, without a view: `playing()`, `position()` and `duration()` (seconds), `muted()`, `loading()`, `error()`, and `play()`, `pause()`, `seek(seconds)`, `setMuted(muted)`. The position is updated four times a second; it stops when its owner goes |
| `MediaControls` | the bar of a player: play and pause, the time, a track to seek (it seeks when let go), and a mute button with `onMute` and a full screen button with `onFullscreen`. Props as above, and `color`, `style` |

`data` may be WAV, MP3 or FLAC, and what else the platform decodes. `formatClock(seconds)` writes 1:15 or 1:02:05. For sound effects and the microphone see [Audio](../native/audio).

## Video and maps

```tsx
import { MapView, VideoPlayer, YouTubePlayer } from 'lupine.native.components';

export const Places = () => (
  <>
    <VideoPlayer src='https://example.com/trip.mp4' aspectRatio={16 / 9} onEnd={() => console.log('the end')} />
    <YouTubePlayer src='https://youtu.be/aqz-KE-bpKQ?t=30' controls />
    <MapView lat={52.52} lng={13.4} zoom={13} height={300} />
  </>
);
```

`VideoPlayer` is a video (a bundled or local file, or an address; `headers` for one that needs a session) with the bar of `MediaControls` over it: play and pause, the time, seek, mute and the whole screen. Props: `src`, `aspectRatio` (16 / 9), `resizeMode` (`'contain'` default, or `'cover'`), `autoPlay`, `loop`, `muted`, `fullscreen` (the button, default true), `autoHide` (the bar goes 3 s after the last press while it plays, and a press on the picture brings it back; default true), `onEnd`, `onError`, `color`, `style`. While it loads and waits for data it shows a spinner. On Windows a video is a window in front of what the app draws, so there the bar is below the picture and stays.

`YouTubePlayer` takes an address of YouTube (watch, youtu.be, shorts, embed; a list, `t=` for the start) or the id of a video, and `autoplay`, `controls`, `loop`, `muted`; it is 16:9. `MapView` shows OpenStreetMap around `lat` and `lng` with a marker (`marker={false}` without), `zoom` 1 to 19, `height` (300). Both are pages of other sites: an iframe on the web, a `WebView` in apps. `parseYouTube`, `youTubeEmbedUrl` and `osmEmbedUrl` build the addresses.

For PDF files and rich text editors in web pages see [lupine.web.components](../lupine.web.components/editors).
