import { insets, media, ScrollView, Size, Text, View, Child } from 'lupine.native.core';
import { col, theme } from './theme';
import { Badge, Icon, Line, Str } from './ui';
import type { IconName } from './icons';

export interface NavItem {
  key: string; // the path of the tab
  label: Str;
  icon: IconName;
  badge?: () => number;
  raised?: boolean;
  testID: string;
}

/** Phones. The raised button lies over the bar, so it is placed beside it, not inside. */
export const BottomTabBar = (p: { items: NavItem[]; active: () => string; onPress: (key: string) => void }) => {
  const raised = p.items.find((i) => i.raised);
  const color = (item: NavItem) => () => theme().c[p.active() === item.key ? 'tabActive' : 'tabInactive'];
  return (
    <View>
      {/* the top of the raised button stands out above the bar (Android doesn't draw outside a view) */}
      {raised && <View style={{ height: 26 }} />}
      <View style={{ backgroundColor: col('tabBar'), paddingBottom: () => insets().bottom }}>
        <Line />
        <View style={{ flexDirection: 'row' }}>
          {p.items.map((item) =>
            item.raised ? (
              <View style={{ flex: 1, height: 56 }} />
            ) : (
              <View testID={item.testID} feedback={false} onPress={() => p.onPress(item.key)} style={{ flex: 1, height: 56, alignItems: 'center', justifyContent: 'center', gap: 2 }}>
                <View style={{ width: 64, height: 26, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={item.icon} size={24} color={color(item)} />
                  {item.badge && (() => (item.badge!() ? <Badge count={item.badge!} style={{ position: 'absolute', top: 0, right: 4 }} /> : null))}
                </View>
                <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '500', color: color(item) }}>{item.label}</Text>
              </View>
            )
          )}
        </View>
      </View>
      {raised && (
        <View style={{ position: 'absolute', top: 0, left: '50%', marginLeft: -32 }}>
          <View
            testID={raised.testID} onPress={() => p.onPress(raised.key)}
            style={{ width: 64, height: 64, borderRadius: 32, borderWidth: 4, borderColor: col('tabBar'), alignItems: 'center', justifyContent: 'center', backgroundColor: col('primary') }}
          >
            <Icon name={raised.icon} size={26} color={col('onPrimary')} />
            <Text numberOfLines={1} style={{ fontSize: 10, fontWeight: '600', color: col('onPrimary') }}>{raised.label}</Text>
          </View>
        </View>
      )}
    </View>
  );
};

/** Wide windows. */
export const Sidebar = (p: { items: NavItem[]; active: () => string; onPress: (key: string) => void; header?: Child }) => (
  <View testID='frame-sidebar' style={{ width: 240, flexDirection: 'row', backgroundColor: col('sidebar') }}>
    <View style={{ flex: 1, paddingTop: () => insets().top }}>
      {p.header}
      <ScrollView style={{ flex: 1 }}>
        {p.items.map((item) => {
          const color = () => theme().c[p.active() === item.key ? 'primary' : 'sidebarText'];
          return (
            <View
              testID={`side-${item.testID}`} onPress={() => p.onPress(item.key)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, height: 40, marginHorizontal: 8, paddingHorizontal: 10, borderRadius: 8, backgroundColor: () => theme().c[p.active() === item.key ? 'selected' : 'sidebar'] }}
            >
              <Icon name={item.icon} size={20} color={color} />
              <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, color }}>{item.label}</Text>
              {item.badge && (() => (item.badge!() ? <Badge count={item.badge!} /> : null))}
            </View>
          );
        })}
      </ScrollView>
    </View>
    <View style={{ width: 1, backgroundColor: col('separator') }} />
  </View>
);

/**
 * The tabs for every width, each item made once: a tab bar at the bottom on phones, a column with the names on the left
 * on wide windows (mobileAbove, as isWide()). The width decides by css (media()), so the page that a server renders shows
 * the right one at once. Put it into Pages with the same width: <Pages side={240} ...><NavBar ... /></Pages>.
 */
export const NavBar = (p: { items: NavItem[]; active: () => string; onPress: (key: string) => void; header?: Child; width?: number }) => {
  const wide = <T,>(narrow: T | (() => T), onWide: T | (() => T)) => media<T>({ base: narrow, mobileAbove: onWide });
  const on = (item: NavItem) => p.active() === item.key;
  // phones: the free space above the bar for the top of the raised one (none without it)
  const band = p.items.some((item) => item.raised) ? 26 : 0;
  return (
    <View testID='frame-nav' style={{ width: wide<Size>('auto', p.width ?? 240), flexDirection: 'row' }}>
      <View
        style={{
          flex: 1, marginTop: wide(band, 0), paddingTop: wide(0, () => insets().top), paddingBottom: wide(() => insets().bottom, 0),
          backgroundColor: wide(col('tabBar'), col('sidebar')),
        }}
      >
        {/* the line over the bar, under the raised one */}
        <View style={{ height: wide(1, 0), backgroundColor: col('separator') }} />
        {p.header && <View style={{ display: wide<'none' | 'flex'>('none', 'flex') }}>{p.header}</View>}
        {/* phones: up over the free space above the bar, where the raised one is (a scroll view cuts what is outside) */}
        <ScrollView style={{ flexGrow: wide(0, 1), flexBasis: wide<Size>('auto', 0), marginTop: wide(band ? -band - 1 : 0, 0) }}>
          <View style={{ flexDirection: wide<'row' | 'column'>('row', 'column'), paddingTop: wide(band ? band + 1 : 0, 0) }}>
            {p.items.map((item) => {
              const color = () => (item.raised ? theme().c.onPrimary : theme().c[on(item) ? 'tabActive' : 'tabInactive']);
              const sideColor = () => theme().c[on(item) ? 'primary' : 'sidebarText'];
              const raised = !!item.raised;
              return (
                <View
                  testID={item.testID} feedback={false} onPress={() => p.onPress(item.key)}
                  style={{
                    flex: wide(1, 0), height: wide(56, 40), alignItems: wide<'center' | 'stretch'>('center', 'stretch'),
                    justifyContent: raised ? wide<'flex-start' | 'center'>('flex-start', 'center') : 'center',
                    marginHorizontal: wide(0, 8), borderRadius: wide(0, 8), backgroundColor: wide('transparent', () => theme().c[on(item) ? 'selected' : 'sidebar']),
                  }}
                >
                  {/* the raised one: a circle over the bar on phones */}
                  <View
                    style={{
                      flexDirection: wide<'column' | 'row'>('column', 'row'), alignItems: 'center', justifyContent: wide<'center' | 'flex-start'>('center', 'flex-start'),
                      gap: wide(2, 12), paddingHorizontal: wide(0, 10),
                      ...(raised && {
                        width: wide<Size>(64, 'auto'), height: wide<Size>(64, 'auto'), marginTop: wide(-26, 0), borderRadius: wide(32, 0), borderWidth: wide(4, 0),
                        borderColor: col('tabBar'), backgroundColor: wide(col('primary'), 'transparent'),
                      }),
                    }}
                  >
                    <View style={{ width: wide<Size>(64, 'auto'), alignItems: 'center' }}>
                      <Icon name={item.icon} color={wide(color, sideColor)} style={{ width: wide(raised ? 26 : 24, 20), height: wide(raised ? 26 : 24, 20) }} />
                    </View>
                    <Text
                      numberOfLines={1}
                      style={{ flex: wide(0, 1), fontSize: wide(raised ? 10 : 11, 15), fontWeight: wide<'500' | '600' | '400'>(raised ? '600' : '500', '400'), color: wide(color, sideColor) }}
                    >
                      {item.label}
                    </Text>
                    {item.badge && (() => (item.badge!() ? <Badge count={item.badge!} style={{ position: wide<'absolute' | 'relative'>('absolute', 'relative'), top: wide(0, 0), left: wide<Size>('50%', 0), marginLeft: wide(8, 0) }} /> : null))}
                  </View>
                </View>
              );
            })}
          </View>
        </ScrollView>
      </View>
      <View style={{ width: wide(0, 1), backgroundColor: col('separator') }} />
    </View>
  );
};

