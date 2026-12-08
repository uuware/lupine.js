import { act, check, click, exists, openGroup, shot, showDemo, sleep, text, touch, until } from '../tester';
import { addFiles, addPhotos, backTopScroll, contactSections, contactsScroll, lazyLoaded, lazyScroll, samples } from './index';

export const testMedia = async () => {
  await openGroup('media');

  // ---- Upload (the pickers of the system can't be driven: files are added as if chosen)
  check('Upload: a photo to start with', text('photos-value'), 'first:done');
  await addPhotos([{ id: 't1', uri: samples[1], name: 'one.png', size: 2048 }]);
  await sleep(150);
  check('Upload: progress while uploading', exists('photos-t1-progress'), true);
  check('Upload: uploading', text('photos-value'), 'first:done t1:uploading');
  await shot('upload-progress', 100);
  check('Upload: done', await until(() => text('photos-value') === 'first:done t1:done', 3000));
  check('Upload: done, no progress', exists('photos-t1-progress'), false);
  await addPhotos([{ id: 't2', uri: samples[2], name: 'fail.png' }]);
  check('Upload: an error', await until(() => text('photos-value').includes('t2:error'), 3000));
  check('Upload: a retry button', exists('photos-t2-retry'), true);
  await shot('upload-error', 100);
  await click('photos-t2-retry', 100);
  check('Upload: again', text('photos-value').includes('t2:uploading'));
  check('Upload: retried, done', await until(() => text('photos-value').includes('t2:done'), 3000));
  await click('photos-t1-remove', 100);
  check('Upload: removed', text('photos-value'), 'first:done t2:done');
  await addPhotos([1, 2, 3, 4, 5].map((i) => ({ id: `m${i}`, uri: samples[i % 3], name: `more-${i}.png` })));
  check('Upload: max 6', text('photos-value').split(' ').length, 6);
  check('Upload: the rest is not taken', text('upload-note'), '1 not taken (max)');
  check('Upload: full, no button', exists('photos-add'), false);
  await click('photos-m1-remove', 100);
  check('Upload: the button again', exists('photos-add'), true);

  await addFiles([{ id: 'f1', uri: 'https://example.com/report.pdf', name: 'report.pdf', size: 120_000 }]);
  await sleep(150);
  check('Upload (files): progress', exists('docs-f1-progress'), true);
  check('Upload (files): done', await until(() => text('docs-value') === 'f1:done', 3000));
  check('Upload (files): done mark', exists('docs-f1-done'), true);
  await addFiles([{ id: 'big', uri: 'https://example.com/movie.mp4', name: 'movie.mp4', size: 9_000_000 }]);
  check('Upload (files): too large', text('upload-note'), '1 not taken (size)');
  await addFiles([{ id: 'f2', uri: 'https://example.com/notes.txt', name: 'notes.txt', size: 300 }]);
  await click('docs-f2-remove', 100);
  await sleep(1500);
  check('Upload (files): removed while uploading stays removed', text('docs-value'), 'f1:done');
  await shot('upload-files', 100);

  // ---- Picture
  await showDemo('picture');
  check('Picture: a data: picture loads', await until(() => exists('pic-data-loaded'), 3000));
  check('Picture: no placeholder once loaded', exists('pic-data-loading'), false);
  check('Picture: a bad one fails', await until(() => exists('pic-bad-error'), 3000));
  check('Picture: a retry', exists('pic-bad-retry'), true);
  await click('pic-bad-retry', 100);
  check('Picture: fails again', await until(() => exists('pic-bad-error'), 3000));
  await click('pic-fix', 100);
  check('Picture: another address loads', await until(() => exists('pic-bad-loaded'), 3000));
  check('Picture: no error then', exists('pic-bad-error'), false);
  await sleep(800);
  check('Picture: lazy ones out of sight wait', lazyLoaded() < 14 || lazyLoaded());
  check('Picture: the last lazy one waits', exists('pic-lazy-13-loading'), true);
  await shot('picture', 300);
  // down a little at a time, as a finger does (a jump to the end skips those between, which then wait)
  for (let y = 300; y <= 2400; y += 300) {
    lazyScroll(y);
    await sleep(120);
  }
  check('Picture: lazy ones load when they come', await until(() => lazyLoaded() === 14, 3000) || lazyLoaded());
  check('Picture: the last lazy one is there', exists('pic-lazy-13-loaded'), true);
  if (await until(() => exists('pic-photo-loaded'), 5000)) {
    await click('pic-photo', 500);
    check('Picture: preview', exists('images'), true);
    await click('images-close', 500);
  } else console.log('TEST skip Picture: preview (no network)');

  // ---- BackTop
  await showDemo('backtop');
  check('BackTop: hidden at the top', text('backtop-value'), 'hidden');
  backTopScroll(800);
  check('BackTop: shown when scrolled', await until(() => text('backtop-value') === 'shown', 1000));
  await shot('backtop', 300);
  await click('backtop-button', 100);
  check('BackTop: back at the top', await until(() => text('backtop-value') === 'hidden', 2000));
  check('BackTopScrollView: has its button', exists('backtop-view-top'), true);

  // ---- IndexBar
  await showDemo('indexbar');
  check('IndexedList: at A', await until(() => text('indexbar-value').endsWith('now at A'), 1000) || text('indexbar-value'));
  await click('contacts-bar-M', 0);
  check('IndexBar: a bubble on a press', exists('contacts-bar-bubble-text') && text('contacts-bar-bubble-text') === 'M');
  check('IndexBar: press a letter', await until(() => text('indexbar-value').endsWith('now at M'), 1500) || text('indexbar-value'));
  check('IndexBar: the part is shown', exists('contacts-title-M'), true);
  await shot('indexbar-press', 100);
  const height = Number(act('contacts-bar', 'height'));
  const last = contactSections[contactSections.length - 1].key;
  touch('contacts-bar', 'start', 11, 3);
  await sleep(100);
  check('IndexBar: the bubble while touching', text('contacts-bar-bubble-text'), 'A');
  for (let i = 1; i <= 8; i++) {
    await sleep(30);
    touch('contacts-bar', 'move', 11, 3 + ((height - 6) * i) / 8);
  }
  await sleep(150);
  check('IndexBar: dragged to the last letter', text('contacts-bar-bubble-text'), last);
  await shot('indexbar-drag', 100);
  touch('contacts-bar', 'end', 11, height - 3);
  await sleep(300);
  check('IndexBar: no bubble after', exists('contacts-bar-bubble'), false);
  check('IndexBar: at the last part', await until(() => text('indexbar-value').endsWith(`now at ${last}`), 1500) || text('indexbar-value'));
  contactsScroll(0);
  check('IndexedList: the current part follows scrolling', await until(() => text('indexbar-value').endsWith('now at A'), 1500) || text('indexbar-value'));
};
