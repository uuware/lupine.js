import { clipboard, createMemo, createSignal, ScrollView, Text, View } from 'lupine.native.core';
import * as icons from 'lupine.core/icons';
import { iconCatalog } from 'lupine.core/icon-catalog';
import { Button, Chips, col, Icon, SearchInput, T, Toast } from '../../index';
import type { IconDef } from '../../index';

// All the icons of lupine.core/icons by category (an app imports only those that it uses; this page has all of them)
const all = icons as unknown as { [camel: string]: IconDef };
const camel = (name: string) => name.replace(/-(\w)/g, (_, c) => c.toUpperCase());
type Found = { name: string; tags: string; category: string };
const every: Found[] = iconCatalog.flatMap((c) => c.icons.map(([name, tags]) => ({ name, tags: tags ?? '', category: c.id })));
const MOST = 120;

/** The icon browser: search by name or words, by category; one pressed shows its code and how it looks. */
const IconBrowser = () => {
  const [query, setQuery] = createSignal('');
  const [category, setCategory] = createSignal(iconCatalog[0]?.id ?? '');
  const [picked, setPicked] = createSignal(every[0]?.name ?? '');
  const found = createMemo(() => {
    const words = query().trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return every.filter((icon) => icon.category === category());
    return every.filter((icon) => words.every((w) => icon.name.includes(w) || icon.tags.includes(w)));
  });
  const code = () => `<Icon name={icons.${camel(picked())}} />`;
  const def = () => all[camel(picked())];
  const cell = { alignItems: 'center', justifyContent: 'center', gap: 6, width: 76, height: 70, borderRadius: 10 } as const;
  return (
    <View style={{ gap: 12 }}>
      <View testID='icons-picked' style={{ flexDirection: 'row', alignItems: 'center', gap: 16, padding: 12, borderRadius: 12, backgroundColor: col('bgSecondary') }}>
        <Icon name={def} size={48} color={col('text')} />
        <View style={{ flex: 1, gap: 6 }}>
          <Text testID='icons-picked-name' style={{ fontSize: 16, fontWeight: '600', color: col('text') }}>{picked}</Text>
          <Text selectable style={{ fontSize: 12, fontFamily: 'monospace', color: col('textSecondary') }}>{code}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Icon name={def} size='md' strokeWidth='thin' />
            <Icon name={def} size='md' strokeWidth='bold' />
            <Icon name={def} size='md' duotone color={col('primary')} />
            <Icon name={def} size='md' gradient={['#ff5f6d', '#ffc371']} />
            <Icon name={def} size='sm' frame='circle' />
          </View>
        </View>
        <Button
          testID='icons-copy' size='small' kind='outline' icon={icons.copy} title='Copy'
          onPress={() => clipboard.set(code()).then(() => Toast.success(code()), () => Toast.error('clipboard'))}
        />
      </View>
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
                testID={`icons-${icon.name}`} onPress={() => setPicked(icon.name)}
                style={{ ...cell, backgroundColor: () => (picked() === icon.name ? col('primaryBg')() : 'transparent') }}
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
