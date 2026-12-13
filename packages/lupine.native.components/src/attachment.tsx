// A file that goes with a message or a form: Attachment (its type or a picture of it, its name and size, the progress of
// its upload, a failure, a button to remove it) and AttachmentList (several, in a row that scrolls or one under another).
import { For, Image, MaybeSignal, ScrollView, Style, Text, View, ViewStyle } from 'lupine.native.core';
import { formatFileSize } from './format';
import * as icons from 'lupine.core/icons';
import { Progress } from './controls';
import { FileTypeIcon } from './file-type';
import { Icon } from './icons';
import { theme } from './theme';
import { Str, val } from './ui';
import { isImageFile } from './upload';

type Box = Style<ViewStyle>;
export type AttachmentStatus = 'idle' | 'uploading' | 'done' | 'error';
export interface AttachmentProps {
  name: Str;
  /** bytes */
  size?: MaybeSignal<number | undefined>;
  /** a picture of it (an image file: path, data: or http(s)) */
  uri?: Str;
  status?: MaybeSignal<AttachmentStatus>;
  /** 0..1 while it is uploaded */
  progress?: MaybeSignal<number>;
  /** why it failed */
  error?: Str;
  /** row (the whole width, default), chip (small, in a line of text), tile (a square: a picture of it, the name under it) */
  variant?: 'row' | 'chip' | 'tile';
  onPress?: () => void;
  /** an x to remove it */
  onRemove?: () => void;
  /** a button to try again when it failed */
  onRetry?: () => void;
  style?: Box;
  testID?: string;
}

/** One attached file. testIDs: <testID>, -name, -meta, -remove, -retry */
export const Attachment = (p: AttachmentProps) => {
  const variant = p.variant ?? 'row';
  const status = () => val(p.status ?? 'idle');
  const failed = () => status() === 'error';
  const picture = () => {
    const uri = p.uri !== undefined ? val(p.uri) : '';
    return uri && (isImageFile(uri) || isImageFile(val(p.name))) ? uri : '';
  };
  const meta = () => {
    if (failed()) return (p.error !== undefined && val(p.error)) || 'Failed';
    if (status() === 'uploading') return `${Math.round(val(p.progress ?? 0) * 100)}%`;
    const size = val(p.size);
    return size !== undefined ? formatFileSize(size) : '';
  };
  const tid = (part: string) => p.testID && `${p.testID}-${part}`;
  const remove = (size: number, style?: Box) =>
    p.onRemove && (
      <View testID={tid('remove')} onPress={p.onRemove} style={{ padding: 4, ...style }}>
        <Icon name={icons.x} size={size} color={() => theme().c.textTertiary} strokeWidth='bold' />
      </View>
    );
  const retry = () => (failed() && p.onRetry ? <View testID={tid('retry')} onPress={p.onRetry} style={{ padding: 4 }}><Icon name={icons.rotateCw} size={16} color={() => theme().c.primary} /></View> : null);
  const thumb = (side: number, radius: number) =>
    picture() ? (
      <Image src={picture()} resizeMode='cover' style={{ width: side, height: side, borderRadius: radius }} />
    ) : (
      <FileTypeIcon name={p.name} size={Math.round(side * 0.9)} label={side >= 28} />
    );
  const border = () => (failed() ? theme().c.error : theme().c.separator);

  if (variant === 'chip')
    return (
      <View
        testID={p.testID} onPress={p.onPress}
        style={{
          flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, height: 32, paddingLeft: 6, paddingRight: p.onRemove ? 2 : 10, maxWidth: 240,
          borderRadius: 8, borderWidth: 1, borderColor: border, backgroundColor: () => theme().c.hover, ...p.style,
        }}
      >
        {() => (picture() ? <Image src={picture()} resizeMode='cover' style={{ width: 22, height: 22, borderRadius: 4 }} /> : <FileTypeIcon name={p.name} size={22} label={false} />)}
        <Text testID={tid('name')} numberOfLines={1} style={{ flexShrink: 1, fontSize: 13, color: () => theme().c.text }}>{p.name}</Text>
        <Text testID={tid('meta')} style={{ fontSize: 12, color: () => (failed() ? theme().c.error : theme().c.textTertiary) }}>{meta}</Text>
        {remove(14)}
      </View>
    );

  if (variant === 'tile')
    return (
      <View testID={p.testID} onPress={p.onPress} style={{ width: 96, gap: 4, ...p.style }}>
        <View style={{ width: 96, height: 96, borderRadius: 10, borderWidth: 1, borderColor: border, backgroundColor: () => theme().c.hover, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          {() => thumb(picture() ? 96 : 52, 0)}
          {() =>
            status() === 'uploading' ? (
              <View style={{ position: 'absolute', left: 8, right: 8, bottom: 8 }}><Progress value={() => val(p.progress ?? 0)} height={4} /></View>
            ) : failed() ? (
              <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' }}>
                {p.onRetry ? <View testID={tid('retry')} onPress={p.onRetry} style={{ padding: 6 }}><Icon name={icons.rotateCw} size={22} color='#ffffff' /></View> : <Icon name={icons.circleAlert} size={22} color='#ffffff' />}
              </View>
            ) : null
          }
          {p.onRemove && (
            <View testID={tid('remove')} onPress={p.onRemove} style={{ position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.55)' }}>
              <Icon name={icons.x} size={13} color='#ffffff' strokeWidth='bold' />
            </View>
          )}
        </View>
        <Text testID={tid('name')} numberOfLines={1} style={{ fontSize: 12, color: () => theme().c.text }}>{p.name}</Text>
        <Text testID={tid('meta')} numberOfLines={1} style={{ fontSize: 11, color: () => (failed() ? theme().c.error : theme().c.textTertiary) }}>{meta}</Text>
      </View>
    );

  return (
    <View
      testID={p.testID} onPress={p.onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 10, borderWidth: 1, borderColor: border, backgroundColor: () => theme().c.bgElevated, ...p.style }}
    >
      <View style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 6, overflow: 'hidden' }}>{() => thumb(picture() ? 40 : 36, 6)}</View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text testID={tid('name')} numberOfLines={1} style={{ fontSize: 14, fontWeight: '500', color: () => theme().c.text }}>{p.name}</Text>
        {() =>
          status() === 'uploading' ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Progress value={() => val(p.progress ?? 0)} height={4} style={{ flex: 1 }} />
              <Text testID={tid('meta')} style={{ fontSize: 12, minWidth: 34, textAlign: 'right', color: () => theme().c.textSecondary }}>{meta}</Text>
            </View>
          ) : (
            <Text testID={tid('meta')} numberOfLines={1} style={{ fontSize: 12, color: () => (failed() ? theme().c.error : theme().c.textTertiary) }}>{meta}</Text>
          )
        }
      </View>
      {retry}
      {() => (status() === 'done' ? <Icon name={icons.circleCheck} size={18} color={() => theme().c.success} /> : null)}
      {remove(16)}
    </View>
  );
};

export interface AttachmentItem {
  id: string;
  name: string;
  size?: number;
  uri?: string;
  status?: AttachmentStatus;
  progress?: number;
  error?: string;
}
/**
 * Several attached files: chips or tiles in a row that scrolls (above the input of a chat), or rows one under another.
 * testIDs: <testID>-<id> for each (and its parts, see Attachment).
 */
export const AttachmentList = <A extends AttachmentItem>(p: {
  items: MaybeSignal<readonly A[]>; variant?: 'row' | 'chip' | 'tile'; onPress?: (item: A) => void; onRemove?: (item: A) => void; onRetry?: (item: A) => void;
  /** chips and tiles: wrap them into more lines instead of one row that scrolls */ wrap?: boolean; style?: Box; testID?: string;
}) => {
  const variant = p.variant ?? 'row';
  const one = (a: A) => (
    <Attachment
      testID={p.testID && `${p.testID}-${a.id}`} variant={variant} name={a.name} size={a.size} uri={a.uri} status={a.status} progress={a.progress} error={a.error}
      onPress={p.onPress && (() => p.onPress!(a))} onRemove={p.onRemove && (() => p.onRemove!(a))} onRetry={p.onRetry && (() => p.onRetry!(a))}
    />
  );
  const list = <For each={p.items}>{one}</For>;
  if (variant === 'row') return <View testID={p.testID} style={{ gap: 8, ...p.style }}>{list}</View>;
  if (p.wrap) return <View testID={p.testID} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, ...p.style }}>{list}</View>;
  return (
    <ScrollView testID={p.testID} horizontal style={{ flexGrow: 0, ...p.style }}>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>{list}</View>
    </ScrollView>
  );
};
