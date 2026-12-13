import { createSignal, View } from 'lupine.native.core';
import { Attachment, AttachmentItem, AttachmentList, Button, T } from '../../index';
import type { Example } from '../types';
import { samples } from './index';

// a picture without a network
const dot = samples[0];

const start: AttachmentItem[] = [
  { id: 'a', name: 'contract.pdf', size: 248_000 },
  { id: 'b', name: 'photo.png', size: 81_000, uri: dot },
  { id: 'c', name: 'budget-2027.xlsx', size: 1_200_000, status: 'uploading', progress: 0.4 },
  { id: 'd', name: 'video.mp4', size: 54_000_000, status: 'error', error: 'Too large' },
];

const Attachments = () => {
  const [items, setItems] = createSignal(start);
  const [progress, setProgress] = createSignal(0.25);
  const remove = (a: AttachmentItem) => setItems(items().filter((x) => x.id !== a.id));
  const retry = (a: AttachmentItem) => setItems(items().map((x) => (x.id === a.id ? { ...x, status: 'done' as const, error: undefined } : x)));
  return (
    <>
      <T kind='caption'>rows</T>
      <AttachmentList testID='att' items={items} onRemove={remove} onRetry={retry} />
      <T kind='caption'>chips in a row that scrolls (above the input of a chat)</T>
      <AttachmentList testID='attc' variant='chip' items={items} onRemove={remove} />
      <T kind='caption'>tiles</T>
      <AttachmentList variant='tile' items={items} onRemove={remove} onRetry={retry} />
      <T kind='caption'>one, with its progress as a signal</T>
      <Attachment testID='att-one' name='report-final.docx' size={512_000} status={() => (progress() >= 1 ? 'done' : 'uploading')} progress={progress} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button testID='att-more' size='small' title='+25%' onPress={() => setProgress(Math.min(1, progress() + 0.25))} />
        <Button testID='att-reset' size='small' title='Reset' onPress={() => (setItems(start), setProgress(0.25))} />
      </View>
    </>
  );
};

export const mediaAttachment: Example[] = [
  {
    id: 'attachment', title: 'Attachment, AttachmentList', render: Attachments,
    test: async (t) => {
      t.check('Attachment: name', t.text('att-a-name'), 'contract.pdf');
      t.check('Attachment: size', t.text('att-a-meta'), '242.2 KB');
      t.check('Attachment: progress', t.text('att-c-meta'), '40%');
      t.check('Attachment: error', t.text('att-d-meta'), 'Too large');
      await t.shot('media-attachment');
      await t.click('att-d-retry', 150);
      t.check('Attachment: retried', t.exists('att-d-retry'), false);
      await t.click('attc-a-remove', 150);
      t.check('AttachmentList: removed', t.exists('att-a'), false);
      await t.click('att-more', 100);
      t.check('Attachment: progress signal', t.text('att-one-meta'), '50%');
      await t.click('att-more', 100);
      await t.click('att-more', 100);
      t.check('Attachment: done', t.text('att-one-meta'), '500 KB');
      await t.click('att-reset', 150);
      t.check('AttachmentList: back', t.exists('att-a'), true);
    },
  },
];
