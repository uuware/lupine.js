import { createSignal, Handle, ScrollView, View } from 'lupine.native.core';
import { BackTop, BackTopScrollView, createBackTop } from '../../back-top';
import { groupByLetter, IndexedList, IndexedListHandle } from '../../index-bar';
import { lazyPictures, Picture } from '../../picture';
import { col } from '../../theme';
import { Avatar, Button, T } from '../../ui';
import { Upload, UploadFile, UploadHandle } from '../../upload';
import type { Example } from '../types';

const row = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12 } as const;
const frame = { height: 260, borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: col('separator') } as const;
/** small pictures that need no network */
export const samples = [
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAnElEQVR42mP4XyXxp1TiZ6Hk91ypL5lSH1Ol3yfKvImVeRkp+zxU7kmg/ENf+fueCndcFW86Kl63VWIgSfUVC2UGklRfNFFmIEn1eQMVBpJUn9FRZSBJ9UkNNQaSVB9XUWMgSfURBXUGklQflNFgIEn1fgkNBpJU7xHRZCBJ9U4BLQaSVG/n0WIgSfUWDm0GklRvZNFhIEn1egZdAGcbNVDPgRhVAAAAAElFTkSuQmCC',
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAnElEQVR42mMwO/TBZM8r4+1PDDfdM1h7Q2/FJd3FZ7TnHdOaeUBzyi71/i1qXetUWlcoNyxSrJ6jUDaNgSTV8gUTGEhSLZvdxUCSapm0FgaSVEsl1jGQpFoypoKBJNXi4UUMJKkWC8phIEm1qG8aA0mqhT0SGEhSLeQcxUCSagG7EAaSVPNb+jGQpJrXxIOBJNU8+k4MJKnm1rIBAERhK5pPQY5xAAAAAElFTkSuQmCC',
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAmklEQVR42mMwOR5pdDjccH+o/p4QvR1BulsDtTf6a63z01jlo77MS22xp8p8d+U5boozXBSmOstPdGQgSbVsrz0DSapluuwYSFIt1WbDQJJqyWZrBpJUS9RbMpCkWqzGgoEk1aIVZgwkqRYuMWEgSbVQoTEDSaoFcw0ZSFLNn2XAQJJqvjQ9BpJU8yTrMpCkmjtem4Ek1VwxWgCg6fCdr4R7dQAAAABJRU5ErkJggg==',
];

// ---- Upload

/**
 * Pretends to upload: a tenth more every 120 ms. A file whose name has "fail" in it fails the first time.
 * A real one: upload={formUpload('https://example.com/api/upload', { headers: { Authorization: `Bearer ${token}` } })}
 */
const failedOnce = new Set<string>();
const pretend = (file: UploadFile, onProgress: (part: number) => void, signal: AbortSignal) =>
  new Promise<string>((done, fail) => {
    let part = 0;
    const timer = setInterval(() => {
      part += 0.1;
      if (/fail/.test(file.name) && part >= 0.4 && !failedOnce.has(file.id)) {
        failedOnce.add(file.id);
        clearInterval(timer);
        return fail(new Error('The server said no'));
      }
      if (part >= 1) {
        clearInterval(timer);
        return done(`https://example.com/files/${file.id}`);
      }
      onProgress(part);
    }, 120);
    signal.addEventListener('abort', () => clearInterval(timer));
  });

const states = (list: readonly UploadFile[]) => list.map((f) => `${f.id}:${f.status}`).join(' ');
let photosHandle: UploadHandle;
let filesHandle: UploadHandle;
/** for the test: files as if they were chosen */
export const addPhotos = (items: Parameters<UploadHandle['add']>[0]) => photosHandle.add(items);
export const addFiles = (items: Parameters<UploadHandle['add']>[0]) => filesHandle.add(items);

const UploadDemo = () => {
  const [photos, setPhotos] = createSignal<readonly UploadFile[]>([
    { id: 'first', name: 'sunset.png', uri: samples[0], size: 213, status: 'done', progress: 1 },
  ]);
  const [docs, setDocs] = createSignal<readonly UploadFile[]>([]);
  const [note, setNote] = createSignal('');
  let n = 0;
  return (
    <>
      <Upload
        testID='photos' ref={(h) => (photosHandle = h)} value={photos} onChange={setPhotos} upload={pretend} max={6}
        onReject={(items) => setNote(`${items.length} not taken (${items[0].reason})`)}
      />
      <T kind='caption' testID='photos-value'>{() => states(photos())}</T>
      <View style={row}>
        <Button testID='photos-samples' size='small' title='Add 2 samples' onPress={() => photosHandle.add([samples[1], { uri: samples[2], name: `fail-${++n}.png` }])} />
      </View>
      <Upload testID='docs' ref={(h) => (filesHandle = h)} accept='files' value={docs} onChange={setDocs} upload={pretend} max={4} maxSize={5_000_000} onReject={(items) => setNote(`${items.length} not taken (${items[0].reason})`)} />
      <T kind='caption' testID='docs-value'>{() => states(docs())}</T>
      <T kind='caption' testID='upload-note'>{note}</T>
    </>
  );
};

// ---- Picture

const bad = 'data:image/png;base64,AAAA';
export const [lazyLoaded, setLazyLoaded] = createSignal(0);
let lazyScroller: Handle;
export const lazyScroll = (y: number) => lazyScroller.scrollTo({ y, animated: false });
const lazyCount = 14;

const PictureDemo = () => {
  const [src, setSrc] = createSignal(bad);
  const photo = (id: number, w = 400, h = 300) => `https://picsum.photos/id/${id}/${w}/${h}`;
  const gallery = [photo(10), photo(20), photo(29), photo(42)];
  return (
    <>
      <View style={row}>
        <Picture testID='pic-photo' src={gallery[0]} width={120} aspectRatio={4 / 3} radius={10} preview={gallery} index={0} />
        <Picture src={gallery[1]} width={120} aspectRatio={4 / 3} radius={10} preview={gallery} index={1} placeholder='icon' />
        <Picture src={photo(64, 200, 200)} width={72} round preview />
        <Picture src={photo(29, 600, 300)} width={120} height={90} resizeMode='contain' background={col('bgSecondary')} radius={10} />
      </View>
      <View style={row}>
        <Picture testID='pic-data' src={samples[1]} width={96} height={96} radius={12} fade={600} />
        <Picture testID='pic-bad' src={src} width={140} height={96} radius={12} />
        <Button testID='pic-fix' size='small' title='Fix the address' onPress={() => setSrc(samples[0])} />
      </View>
      <T kind='caption' testID='pic-lazy-value'>{() => `lazy: ${lazyLoaded()} of ${lazyCount} loaded`}</T>
      <View style={frame}>
        <ScrollView ref={(h) => (lazyScroller = h)} onScroll={lazyPictures} style={{ flex: 1 }}>
          <View style={{ padding: 10, gap: 10 }}>
            {Array.from({ length: lazyCount }, (_, i) => (
              <Picture testID={`pic-lazy-${i}`} src={samples[i % 3]} height={150} radius={8} lazy margin={0} root={() => lazyScroller} onLoad={() => setLazyLoaded(lazyLoaded() + 1)} />
            ))}
          </View>
        </ScrollView>
      </View>
    </>
  );
};

// ---- BackTop

let backTopScroller: Handle;
export const backTopScroll = (y: number) => backTopScroller.scrollTo({ y, animated: false });

const BackTopDemo = () => {
  const top = createBackTop({ visibleAfter: 200 });
  const lines = (prefix: string) => Array.from({ length: 40 }, (_, i) => <View style={{ height: 44, justifyContent: 'center', paddingHorizontal: 14 }}><T>{`${prefix} ${i + 1}`}</T></View>);
  return (
    <>
      <View style={frame}>
        <ScrollView ref={(h) => (top.ref(h), (backTopScroller = h))} onScroll={top.onScroll} style={{ flex: 1 }}>{lines('Row')}</ScrollView>
        <BackTop testID='backtop-button' control={top} />
      </View>
      <T kind='caption' testID='backtop-value'>{() => (top.visible() ? 'shown' : 'hidden')}</T>
      <T kind='caption'>The same in one: BackTopScrollView</T>
      <BackTopScrollView testID='backtop-view' visibleAfter={150} style={frame}>{lines('Line')}</BackTopScrollView>
    </>
  );
};

// ---- IndexBar

const firstNames = [
  'Émile', '9 Lives Café', 'Aaron', 'Abigail', 'Adam', 'Alice', 'Amelia', 'Andrew', 'Bella', 'Benjamin', 'Bruno', 'Caleb', 'Chloe', 'Clara', 'Daniel', 'Diana', 'Dylan',
  'Eleanor', 'Elijah', 'Emma', 'Ethan', 'Felix', 'Fiona', 'Gabriel', 'Grace', 'Hannah', 'Henry', 'Isaac', 'Isla', 'Jack', 'Julia', 'Kai', 'Kira',
  'Liam', 'Lucy', 'Mason', 'Mia', 'Noah', 'Nora', 'Olivia', 'Oscar', 'Paul', 'Penelope', 'Quentin', 'Rachel', 'Ryan', 'Sofia', 'Samuel',
  'Theo', 'Tessa', 'Uma', 'Victor', 'Violet', 'William', 'Willow', 'Xavier', 'Yara', 'Zachary', 'Zoe',
];
const lastNames = ['Adams', 'Brown', 'Chen', 'Davis'];
/** about 200 names */
export const contactNames = firstNames.flatMap((first, i) => lastNames.slice(0, 3 + (i % 2)).map((last) => `${first} ${last}`)).slice(0, 200);
export const contactSections = groupByLetter(contactNames, (name) => name);
export const [contactSection, setContactSection] = createSignal('');
let contacts: IndexedListHandle;
export const contactsScroll = (y: number) => contacts.scrollTo({ y, animated: false });

const IndexBarDemo = () => (
  <>
    <View style={{ ...frame, height: 380 }}>
      <IndexedList testID='contacts' ref={(h) => (contacts = h)} sections={contactSections} itemHeight={52} onSection={setContactSection}>
        {(name: string) => (
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16, paddingRight: 30 }}>
            <Avatar name={name} color='auto' size='sm' />
            <T numberOfLines={1}>{name}</T>
          </View>
        )}
      </IndexedList>
    </View>
    <T kind='caption' testID='indexbar-value'>{() => `${contactNames.length} names, now at ${contactSection()}`}</T>
  </>
);

export const media: Example[] = [
  { id: 'upload', title: 'Upload: photos, files, progress, retry, max', render: UploadDemo },
  { id: 'picture', title: 'Picture: placeholder, fade, error and retry, lazy, preview', render: PictureDemo },
  { id: 'backtop', title: 'BackTop, BackTopScrollView', render: BackTopDemo },
  { id: 'indexbar', title: 'IndexBar, IndexedList: contacts A–Z', render: IndexBarDemo },
];
