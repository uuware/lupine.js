import { Child, insets, Text, View, windowInfo } from 'lupine.native.core';
import { createSignal } from 'lupine.core';
import { tr } from './i18n';
import { BottomSheet, openOverlay } from './overlay';
import { col, theme } from './theme';
import { KeyboardScrollView, Str } from './ui';

export interface SheetOptions<T> {
  title?: Str;
  /** with it there is a button that closes the sheet with this value */
  done?: () => T;
  doneText?: Str;
  /** the content may be taller than the window */
  scroll?: boolean;
  testID?: string;
  render: (close: (value: T | null) => void) => Child;
}

const sheetColor = () => theme().c[theme().mode === 'dark' ? 'bgElevated' : 'bgSecondary'];

/** A sheet from the bottom that answers with a value, or null if it was closed. */
export const openSheet = <T,>(p: SheetOptions<T>): Promise<T | null> =>
  new Promise((resolve) => {
    openOverlay((remove) => {
      const [open, setOpen] = createSignal(true);
      const close = (value: T | null) => {
        if (!open()) return;
        setOpen(false);
        resolve(value);
        setTimeout(remove, 300);
      };
      const id = p.testID ?? 'picker';
      const button = (title: Str, bold: boolean, testID: string, onPress: () => void) => (
        <View testID={testID} onPress={onPress} style={{ height: 44, justifyContent: 'center', paddingHorizontal: 12, alignSelf: bold ? 'flex-end' : 'flex-start' }}>
          <Text numberOfLines={1} style={{ fontSize: 17, fontWeight: bold ? '600' : '400', color: col('primary') }}>{title}</Text>
        </View>
      );
      const body = (
        <View style={{ paddingTop: 6, paddingBottom: () => insets().bottom + 16 }}>
          {p.render(close)}
        </View>
      );
      return (
        <BottomSheet
          visible={open} onClose={() => close(null)} color={sheetColor} maxWidth={560} maxHeight={() => windowInfo().height * 0.88} testID={id}
          head={
            <View style={{ height: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6 }}>
              <View style={{ width: 112 }}>{button(tr('ln.cancel', 'Cancel'), false, `${id}-cancel`, () => close(null))}</View>
              <Text numberOfLines={1} style={{ flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: col('text') }}>{p.title ?? ''}</Text>
              <View style={{ width: 112 }}>{p.done && button(p.doneText ?? tr('ln.done', 'Done'), true, `${id}-done`, () => close(p.done!()))}</View>
            </View>
          }
        >
          {p.scroll ? <KeyboardScrollView style={{ flexShrink: 1 }}>{body}</KeyboardScrollView> : body}
        </BottomSheet>
      );
    });
  });
