import { clipboard, createMemo, createSignal, ScrollView, Text, View } from 'lupine.native.core';
import * as icons from 'lupine.core/icons';
import { iconCatalog } from 'lupine.core/icon-catalog';
import { Button, Chips, col, Icon, SearchInput, T, Toast } from '../../index';
import type { IconDef } from '../../index';
import { attrs, pickedIcon, pickedLook, pickedSize, setPickedIcon, setPickedLook } from './looks';

// All the icons of lupine.core/icons by category (an app imports only those that it uses; this page has all of them)
const all = icons as unknown as { [camel: string]: IconDef };
const camel = (name: string) => name.replace(/-(\w)/g, (_, c) => c.toUpperCase());
type Found = { name: string; tags: string; category: string };
const every: Found[] = iconCatalog.flatMap((c) => c.icons.map(([name, tags]) => ({ name, tags: tags ?? '', category: c.id })));
const MOST = 120;
setPickedIcon(every[0]?.name ?? '');

/**
 * The panel at the top of the page (it stays there): the icon picked in the browser, in the look picked among the
 * examples below it, and the code of both to copy.
 */
export const IconPanel = () => {
  const code = () => {
    const name = `icons.${camel(pickedIcon())}`;
    const look = pickedLook();
    return look ? look.code(name) : `<Icon name={${name}} ${attrs({ size: pickedSize() })} />`;
  };
  const def = () => all[camel(pickedIcon())];
  return (
    <View testID='icons-picked' style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: col('primary'), backgroundColor: col('bgElevated') }}>
      <View testID='icons-preview' style={{ minWidth: 56, minHeight: 56, alignItems: 'center', justifyContent: 'center' }}>
        {() => {
          const look = pickedLook();
          return look ? look.show(def(), { testID: 'icons-preview-icon' }, true) : <Icon testID='icons-preview-icon' name={def()} size={pickedSize()} />;
        }}
      </View>
      <View style={{ flex: 1, gap: 6 }}>
        <Text testID='icons-picked-name' style={{ fontSize: 16, fontWeight: '600', color: col('text') }}>{pickedIcon}</Text>
        <Text testID='icons-code' selectable style={{ fontSize: 12, fontFamily: 'monospace', color: col('textSecondary') }}>{code}</Text>
      </View>
      <View style={{ gap: 6 }}>
        <Button
          testID='icons-copy' size='small' kind='outline' icon={icons.copy} title='Copy'
          onPress={() => clipboard.set(code()).then(() => Toast.success(code()), () => Toast.error('clipboard'))}
        />
        {() => (pickedLook() ? <Button testID='icons-plain' size='small' kind='ghost' title='Plain' onPress={() => setPickedLook(null)} /> : null)}
      </View>
    </View>
  );
};

/** The icon browser: search by name or words, by category; the one pressed goes into the panel at the top (IconPanel). */
const IconBrowser = () => {
  const [query, setQuery] = createSignal('');
  const [category, setCategory] = createSignal(iconCatalog[0]?.id ?? '');
  const found = createMemo(() => {
    const words = query().trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return every.filter((icon) => icon.category === category());
    return every.filter((icon) => words.every((w) => icon.name.includes(w) || icon.tags.includes(w)));
  });
  const cell = { alignItems: 'center', justifyContent: 'center', gap: 6, width: 76, height: 70, borderRadius: 10 } as const;
  return (
    <View style={{ gap: 12 }}>
      <SearchInput testID='icons-search' value={query} onChangeText={setQuery} placeholder={`Search ${every.length} icons`} />
      {() =>
        query().trim() ? (
          <T kind='caption' testID='icons-count'>{`${found().length} found${found().length > MOST ? `, the first ${MOST} shown` : ''}`}</T>
        ) : (
          <ScrollView horizontal style={{ flexGrow: 0 }}>
            <Chips testID='icons-category' style={{ flexWrap: 'nowrap' }} value={category} onChange={setCategory} options={iconCatalog.map((c) => ({ value: c.id, label: `${c.en} ${c.icons.length}` }))} />
          </ScrollView>
        )
      }
      <View testID='icons-grid' style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
        {() =>
          found()
            .slice(0, MOST)
            .map((icon) => (
              <View
                testID={`icons-${icon.name}`} onPress={() => setPickedIcon(icon.name)}
                style={{ ...cell, backgroundColor: () => (pickedIcon() === icon.name ? col('primaryBg')() : 'transparent') }}
              >
                <Icon name={all[camel(icon.name)]} size={24} color={col('text')} />
                <Text numberOfLines={1} style={{ maxWidth: 72, fontSize: 10, color: col('textSecondary') }}>{icon.name}</Text>
              </View>
            ))
        }
      </View>
    </View>
  );
};

export const iconBrowserExample = {
  id: 'icon-browser',
  title: 'Icon browser: all the icons of lupine.core/icons',
  render: () => <IconBrowser />,
};
