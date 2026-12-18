---
title: 媒体和文档
---

# 媒体和文档

## 图片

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

`openImages({ images, index?, onIndex?, onLongPress? })` 全屏显示图片：左右滑动切换，双指或双击缩放，向下拉关闭。`Zoomable` 让任何内容可以就地缩放（双指、双击、拖动）；`max`（默认 4）、`onZoom(zoomed)`（例如放大期间让外面的翻页停下来）、`onLongPress`。

<img src="/lupine.js/assets/doc/demo/pictures.png" width="300" alt="openImages, Zoomable">

带各种状态的图片：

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

`Picture` 是一个 `Image`：加载时显示占位，加载完淡入；加载失败时显示一张破损的图片，点它可以重新加载。

| 属性 | 说明 |
| --- | --- |
| `src` | 地址（可以是 signal） |
| `width` `height` `aspectRatio` | 尺寸，或宽度加 `aspectRatio`（宽 / 高）；不给宽度时占满可用的宽度 |
| `resizeMode` | `'cover'`（默认）、`'contain'`、`'stretch'`、`'center'` |
| `radius` `round` `background` | 圆角、圆形、没有图片时的背景色 |
| `placeholder` | `'skeleton'`（默认）、`'icon'`、`'none'`，或任意内容 |
| `fade` | 淡入的毫秒数（250）；0 表示不淡入 |
| `lazy` `margin` `root` | 离窗口不到 `margin` 像素（300）时才加载；在比窗口小的滚动视图里，`root`（那个滚动视图的 handle，或返回它的函数）让它还要等到靠近滚动视图的可见部分 |
| `retry` | 加载失败后可以点击重试（默认 true） |
| `preview` `index` | 点击时全屏显示；给一组地址时，可以在它们之间滑动，当前这张是第 `index` 张 |
| `onPress` `onLoad({ width, height })` `onError(message)` | 点击已加载的图片（代替 `preview`）、加载完成、加载失败 |
| `headers` | 请求的 header |

懒加载的图片每 300 毫秒检查一次是否靠近了窗口；把 `lazyPictures` 设为滚动视图的 `onScroll`，滚动时它们会立刻检查。

## 图片网格、稍后创建的部分

```tsx
import { ScrollView, View } from 'lupine.native.core';
import { ImageList, LazyLoad, lazyLoads, T } from 'lupine.native.components';

const photos = ['https://example.com/1.jpg', 'https://example.com/2.jpg', 'https://example.com/3.jpg'];

export const Trip = () => (
  <ScrollView onScroll={lazyLoads} style={{ flex: 1 }}>
    <ImageList images={photos} columns={3} gap={4} radius={6} />
    <ImageList images={[{ src: photos[0], caption: '河流' }, { src: photos[1], caption: '峡谷' }]} minWidth={110} aspectRatio={4 / 3} captions='over' lazy />
    <LazyLoad height={300} onShow={() => console.log('shown')} placeholder={<View style={{ flex: 1, backgroundColor: '#eeeeee' }} />}>
      <T>靠近窗口时才创建</T>
    </LazyLoad>
  </ScrollView>
);
```

`ImageList` 是由 `Picture` 组成的网格；点击后全屏显示，可以左右滑动浏览。属性：`images`（图片地址，或 `{ src, caption }`），`columns`（数字），不设时按 `minWidth`（100）放下尽可能多的列；`gap`（4）、`aspectRatio`（1：正方形）、`radius`、`captions`（`'below'` 默认，或 `'over'`：盖在图片底部）、`preview`（`false`：不全屏显示）、`onPress(index)`（代替全屏显示）、`lazy`、`root`、`style`。

`LazyLoad` 里的内容要等它进入窗口 `margin` px（300）范围内才创建；在那之前是一个高 `height`（120）的 `placeholder`。创建后调用一次 `onShow`。`root` 和图片的相同。和延迟加载的图片一样，它们每 300 ms 检查一次；把 `lazyLoads` 设为滚动视图的 `onScroll`，两者都会立即检查。

## 前后对比

```tsx
import { createSignal } from 'lupine.native.core';
import { CompareSlider } from 'lupine.native.components';

export const Retouch = () => {
  const [at, setAt] = createSignal(0.5);
  return <CompareSlider before='https://example.com/old.jpg' after='https://example.com/new.jpg' value={at} onChange={setAt} />;
};
```

`CompareSlider` 把两张图叠在一起，中间有一条可以拖动的分界线：`before` 在左边（`vertical` 时在上面），`after` 在右边。它们可以是图片地址，也可以是任意内容。另有 `value`（分界线的位置，0 到 1；默认 0.5）、`onChange`、`labels`（角上的文字，默认“之前”和“之后”；`false`：不显示）、`aspectRatio`（没有高度时为 4 / 3）、`style`。

## 上传

```tsx
import { createSignal } from 'lupine.native.core';
import { formUpload, Toast, Upload, UploadFile } from 'lupine.native.components';

export const Attachments = (p: { token: string }) => {
  const [photos, setPhotos] = createSignal<readonly UploadFile[]>([]);
  const [docs, setDocs] = createSignal<readonly UploadFile[]>([]);
  const upload = formUpload('https://example.com/api/upload', { headers: { Authorization: `Bearer ${p.token}` } });
  return (
    <>
      <Upload value={photos} onChange={setPhotos} upload={upload} max={9} maxSize={10_000_000} onReject={(items) => Toast.warning(`有 ${items.length} 个文件没有添加`)} />
      <Upload accept='files' types='application/pdf' value={docs} onChange={setDocs} upload={upload} max={4} />
    </>
  );
};
```

`Upload` 选择照片（显示为缩略图网格），或者用 `accept='files'` 选择文件（显示为列表）。每个文件上传时显示进度，带一个 × 用来删除，失败时显示“重试”；点照片会全屏显示。

| 属性 | 说明 |
| --- | --- |
| `value` `onChange` | 文件：一个用 `onChange` 更新的 signal，或者初始的文件 |
| `upload(file, onProgress, signal)` | 发送一个文件；`onProgress(0..1)`；返回值保存为 `url`。没有它时文件立刻算作完成 |
| `accept` | `'images'`（默认，系统相册）或 `'files'`（配合 `types`，比如 `'application/pdf,audio/*'`） |
| `multiple` `camera` | 一次可以选多个（默认 true）；用相机代替相册 |
| `max` `maxSize` | 最多几个（到了这个数，添加按钮就消失）、每个最多多少字节 |
| `onReject(items)` | 没有添加的文件：`{ name, reason }`，`reason` 是 `'max'`、`'size'` 或 `'type'` |
| `drop` | 拖到它上面的文件会被添加（macOS 和 Windows；默认 true） |
| `onPreview(file, index)` | 点击照片时调用，代替全屏显示 |
| `size` `label` `icon` `disabled` | 缩略图的边长（84）、按钮的文字和图标 |
| `ref(handle)` | `add(items)`（就像用户选了这些文件）、`pick()`、`remove(id)`、`retry(id)`、`files()` |

`UploadFile` 是 `{ id, name, uri, size?, status, progress, url?, error? }`；`status` 是 `'uploading'`、`'done'` 或 `'error'`。`formUpload(url, { field?, data?, headers?, method?, result? })` 生成一个 `upload` 函数：用 `multipart/form-data` 提交文件（字段名 `file`，`data` 作为其他字段），保存返回的 JSON 里的 `url`，或者 `result(response)` 的返回值。lupine.native.core 的 fetch 不报告上传进度，所以它的进度在收到回复时从 0 直接变成 1。

<img src="/lupine.js/assets/doc/demo/upload.png" width="320" alt="Upload">

## 文件和附件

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
    <Attachment name='notes.docx' status='error' error='没有网络' onRetry={() => {}} />
    <AttachmentList variant='chip' items={[{ name: 'a.png', uri: 'https://example.com/a.png' }, { name: 'b.zip', size: 12000 }]} onRemove={(item) => console.log(item.name)} />
  </View>
);

fileTypeOf('song.mp3'); // { ext: 'mp3', kind: 'audio', color: '#…', icon: … }
```

| 名称 | 属性 |
| --- | --- |
| `FileTypeIcon` | 一张纸的图标，上面写着扩展名，颜色表示文件的种类：`name`（文件名、地址、MIME 类型、扩展名，或以 `/` 结尾的文件夹）、`variant`（`'soft'` 默认、`'solid'`、`'outline'`、`'mono'`）、`size`（`'small'` 24、`'medium'` 36、`'large'` 48、`'xlarge'` 64，或数字）、`label`（上面的扩展名；`false`：显示这种文件的图标）、`color` |
| `Attachment` | 消息或表单里的一个文件：`name`、`size`（字节）、`uri`（图片会显示缩略图）、`status`（`'idle'`、`'uploading'`、`'done'`、`'error'`）、`progress`、`error`、`variant`（`'row'` 默认、`'chip'`、`'tile'`）、`onPress`、`onRemove`（一个 ×）、`onRetry`（失败时） |
| `AttachmentList` | 排成一列（`row`）或排成可以横向滚动的一行（`chip`、`tile`）的附件：`items`（`Attachment` 的属性）、`variant`、`onPress`、`onRemove`、`onRetry`（都收到那一项）、`wrap`（小标签排成多行） |

`fileTypeOf(nameOrMime)` 返回 `{ ext, kind, color, icon }`；`kind` 是 `'pdf'`、`'document'`、`'spreadsheet'`、`'presentation'`、`'image'`、`'design'`、`'video'`、`'audio'`、`'archive'`、`'code'`、`'data'`、`'text'`、`'font'`、`'ebook'`、`'executable'`、`'model'`、`'folder'` 或 `'other'`。

<img src="/lupine.js/assets/doc/demo/filetype.png" width="300" alt="FileTypeIcon"> <img src="/lupine.js/assets/doc/demo/attachment.png" width="300" alt="Attachment">

## 长页面和长列表

```tsx
import { ScrollView, View } from 'lupine.native.core';
import { Avatar, BackTop, BackTopScrollView, createBackTop, groupByLetter, IndexedList, T } from 'lupine.native.components';

const rows = () => Array.from({ length: 100 }, (_, i) => <T style={{ padding: 12 }}>{`第 ${i + 1} 行`}</T>);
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

| 名称 | 说明 |
| --- | --- |
| `createBackTop({ visibleAfter? })` | 把滚动视图（它的 `ref` 和 `onScroll`；`VirtualList` 也可以）和 `BackTop` 连起来；另有 `visible()`、`y()`、`toTop(animated?)` |
| `BackTop` | 滚动视图外层 View 右下角的圆形按钮；滚过 `visibleAfter` 像素（400）后出现，点它回到顶部：`control`、`right`、`bottom`（16）、`size`（44）、`icon`、`color`、`background`、`onPress` |
| `BackTopScrollView` | 两者合在一起：`ScrollView` 的属性，加上 `visibleAfter`、`backTop`（按钮的属性，或 `false`）、`insetBottom`（按钮放在屏幕底部安全区之上）。它的 style 是外层 View 的，所以要给它一个高度（`flex: 1`） |
| `IndexedList` | 行高固定（`itemHeight`）的 `SectionList`，右边带 `IndexBar`：`sections`、`titleHeight`（28）、`title(section)`、`indexBar`（`false`：不要字母栏）、`onSection(key)`、`ref`（`scrollToSection(key)`、`scrollTo`），以及 `VirtualList` 的属性 |
| `IndexBar` | 单独的字母栏：`letters`、`current`（高亮）、`onSelect(letter, index)`、`bubble`（默认 true）、`letterHeight`（最多 16）、`color` |
| `groupByLetter(items, nameOf, keyOf?)` | 生成分组 `{ key, title?, items }`：A 到 Z（去掉重音，É 算 E），其他的放在 `#`；`keyOf(name)` 可以自己决定分组，比如中文名字按拼音 |

点字母栏上的字母，或手指在字母上滑动，列表就跳到那一组，同时旁边的气泡显示这个字母。字母栏会高亮当前顶部的分组。

## Markdown 和 HTML

```tsx
import { Html, Markdown } from 'lupine.native.components/markdown';

const text = `# 你好

- **粗体**和*斜体*
- [一个链接](https://example.com)
- [x] 已完成

| 名称 | 值 |
| --- | --- |
| a | 1 |`;

export const Article = () => (
  <>
    <Markdown text={text} fontSize={16} onLink={(url) => console.log(url)} />
    <Html html='<p>带有<b>粗体</b>的文字</p>' />
  </>
);
```

`Markdown` 用平台的控件显示标题、列表、任务、粗体、斜体、链接、行内代码和代码块（由 `CodeBlock` 着色）、图片、引用和表格。文中的 HTML 也能识别：`<img>` 和它的 `width`（`200`、`50%`；最宽到正文宽度），同一行或表格单元格里的几张图片并排显示，`<b>`、`<i>`、`<a>`、`<sub>`（小字说明）、`<br>`，以及 `<table>`、`<div>` 这样的块（到空行为止）。`Html` 只显示构成文字的部分，样式和脚本会被忽略。两者都接受 `fontSize`、`onLink`（默认 `openURL`）、`image(src)`（文中图片的地址）和 `style`。`parseMarkdown` 和 `parseHtml` 返回不带界面的块；一行里的图片是带 `image`（`src`、`alt`、`width`）的片段，单独的图片是 `image` 块。

## 代码

```tsx
import { CodeBlock, tokenize } from 'lupine.native.components';

const source = `const [count, setCount] = createSignal(0);`;

export const Example = () => <CodeBlock language='ts' code={source} lineNumbers />;

const tokens = tokenize(source, 'ts'); // [{ type: 'keyword', text: 'const' }, { type: 'plain', text: ' ' }, ...]
```

`CodeBlock` 用颜色显示代码，行太长时可以横向滚动。属性：`code`、`language`（`ts`、`tsx`、`js`、`json`、`css`、`html`、`xml`、`bash`、`sh`、`python`……；其他语言不着色）、`lineNumbers`、`copy`（复制按钮，默认 true）、`fontSize`、`colors`（给某些种类的词换颜色）、`style`。颜色随浅色或深色主题变化（`codeColors()`）。`tokenize(code, language)` 把代码切成词（`keyword`、`string`、`number`、`comment`、`function`、`type`、`tag`、`attr`、`property`、`operator`、`punct`、`variable`、`plain`），合起来就是原来的代码。

<img src="/lupine.js/assets/doc/demo/code-block.png" width="300" alt="CodeBlock">

显示差异或需要注意的部分：`diff` 给以 `+` 和 `-` 开头的行上色，`highlightLines={[2, 3]}` 标出某些行（从 1 开始），`title` 在代码上方加一个显示文件名和图标的标题栏。

```tsx
<CodeBlock title='src/pickers.tsx' language='ts' diff lineNumbers code={'-const first = 0;\n+const first = p.firstDay ?? 1;'} />
<CodeBlock language='tsx' highlightLines={[2]} code={source} />
```

`codeMarks(code, diff, highlight)` 以 `[index, 'add' | 'del' | 'mark']` 的形式返回被标记的行。

<img src="/lupine.js/assets/doc/demo/codediff.png" width="300" alt="CodeBlock diff">

## 二维码和条形码

```tsx
import { Barcode, encodeQR, qrPath, QRCode } from 'lupine.native.components/qrcode';

export const Codes = () => (
  <>
    <QRCode value='https://example.com' size={180} ecLevel='M' radius={0.3} />
    <Barcode value='ABC-12345' height={60} text />
  </>
);

const qr = encodeQR('Hello'); // 自己绘制时用：qr.size、qr.isDark(x, y)
const svgPath = qrPath(qr, 4); // 一条 SVG 路径，四周留 4 个模块的空白
```

`QRCode`：`value`、`size`（不给时和父元素一样宽）、`ecLevel`（`'L'`、`'M'`、`'Q'`、`'H'`）、`margin`（空白区，单位是模块）、`radius`（0 到 0.5：圆角模块）、`color`、`background`。在深色页面上它也保持浅底深码，方便扫码。`Barcode` 是 Code 128：`value`、`height`、`module`（最细条的宽度）、`text`（在下方显示内容）、`color`、`background`。`encodeQR(text, { ecLevel?, minVersion?, maxVersion?, mask?, mode? })` 和 `code128(text)`（条）/ `code128Values(text)`（符号值）是编码器。

扫码见[相机和视频](../native/camera-video)。

<img src="/lupine.js/assets/doc/demo/codes.png" width="300" alt="QRCode, Barcode">

## 声音

```tsx
import { AudioPlayer, createAudioPlayback, MediaControls } from 'lupine.native.components';

export const Lesson = () => <AudioPlayer src='sounds/lesson-1.mp3' title='第 1 课' subtitle='音阶' />;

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

| 名称 | 说明 |
| --- | --- |
| `AudioPlayer` | 带 `title`、`subtitle`（演奏者）和控制栏的声音：`src`（打包进应用的或本地的文件）或 `data`（字节），`loop`、`autoPlay`、`onEnd`、`color`、`style` |
| `createAudioPlayback({ src?, data?, volume?, loop?, onEnd? })` | 播放声音，不带界面：`playing()`、`position()` 和 `duration()`（秒）、`muted()`、`loading()`、`error()`，以及 `play()`、`pause()`、`seek(seconds)`、`setMuted(muted)`。播放位置每秒更新四次；所属组件销毁时停止 |
| `MediaControls` | 播放器的控制栏：播放和暂停、时间、拖动定位的进度条（松手时定位），有 `onMute` 时加静音按钮，有 `onFullscreen` 时加全屏按钮。属性如上，另有 `color`、`style` |

`data` 可以是 WAV、MP3、FLAC，以及平台能解码的其他格式。`formatClock(seconds)` 写成 1:15 或 1:02:05。音效和麦克风见[音频](../native/audio)。

## 视频和地图

```tsx
import { MapView, VideoPlayer, YouTubePlayer } from 'lupine.native.components';

export const Places = () => (
  <>
    <VideoPlayer src='https://example.com/trip.mp4' aspectRatio={16 / 9} onEnd={() => console.log('the end')} />
    <YouTubePlayer src='https://youtu.be/aqz-KE-bpKQ?t=30' controls />
    <MapView lat={39.9} lng={116.4} zoom={13} height={300} />
  </>
);
```

`VideoPlayer` 是视频（打包的或本地的文件，或网址；需要登录的地址用 `headers`），上面盖着 `MediaControls` 的控制栏：播放和暂停、时间、拖动跳转、静音和全屏。属性：`src`、`aspectRatio`（16 / 9）、`resizeMode`（`'contain'` 默认，或 `'cover'`）、`autoPlay`、`loop`、`muted`、`fullscreen`（全屏按钮，默认 true）、`autoHide`（播放时最后一次点击 3 秒后控制栏隐藏，点画面再出来；默认 true）、`onEnd`、`onError`、`color`、`style`。加载和等待数据时显示转圈。在 Windows 上视频是盖在应用画面前面的独立窗口，所以控制栏放在画面下方，也不会隐藏。

`YouTubePlayer` 接受 YouTube 地址（watch、youtu.be、shorts、embed；播放列表，`t=` 指定开始时间）或视频 id，以及 `autoplay`、`controls`、`loop`、`muted`；比例为 16:9。`MapView` 显示 `lat`、`lng` 附近的 OpenStreetMap 地图并带标记（`marker={false}` 不要标记），`zoom` 为 1 到 19，`height`（300）。两者都是别的网站的页面：网页上是 iframe，应用里是 `WebView`。`parseYouTube`、`youTubeEmbedUrl` 和 `osmEmbedUrl` 用来生成地址。

网页里的 PDF 和富文本编辑器见 [lupine.web.components](../lupine.web.components/editors)。
