import { Canvas, Child, insets, MaybeSignal, openURL, ScrollView, Slider, Style, Switch, Text, TextStyle, View, ViewStyle, windowInfo } from 'lupine.native.core';
import { createSignal, onCleanup } from 'lupine.core';
import { Badge, Card, col, Grid, Icon, IconButton, lang, languages, Line, Particles, ParticlesHandle, Row, router, Screen, Section, setLang, setThemePref, Str, T, t, theme, themePref, themes, Toast, tr, val } from '../index';
import type { Game } from './app';
import { buttonColor, buttonGradient, lockedGradient, pageGradient, presetColors, themePresets } from './themes';
import * as icons from 'lupine.core/icons';
import type { IconName } from '../icons';

const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;

// ---- pieces of the pages

/** The background of a game's page. */
export const GamePage = (p: { testID?: string; children?: Child }) => (
  <View testID={p.testID} style={{ flex: 1, backgroundColor: col('bg') }}>
    <View pointerEvents='none' style={{ ...fill, backgroundImage: pageGradient }} />
    {p.children}
  </View>
);

// a mini program: the header is the row of the capsule (windowInfo().bar), its right side left of the capsule
const bar = () => windowInfo().bar;
export const GameHeader = (p: { title?: Str; game?: Game; onBack?: () => void; left?: Child; right?: Child; plain?: boolean; testID?: string }) => (
  <View testID={p.testID} style={{ paddingTop: () => bar()?.top ?? insets().top, backgroundColor: () => (p.plain ? 'transparent' : theme().c.bgElevated), ...(p.plain ? null : { boxShadow: '0 2px 8px rgba(0,0,0,0.18)' }) }}>
    <View style={{ height: () => bar()?.height ?? 48, flexDirection: 'row', alignItems: 'center', paddingLeft: 8, paddingRight: () => (bar() ? bar()!.right + 4 : 8) }}>
      <View style={{ minWidth: () => (bar() ? 44 : 92), flexDirection: 'row' }}>{p.onBack && <IconButton name={icons.chevronLeft} size={26} testID='header-back' onPress={() => (p.game?.play('click'), p.onBack!())} />}{p.left}</View>
      <Text numberOfLines={1} style={{ flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: col('text') }}>{p.title || ''}</Text>
      <View style={{ minWidth: () => (bar() ? 44 : 92), flexDirection: 'row', justifyContent: 'flex-end' }}>{p.right}</View>
    </View>
  </View>
);

/** A wide button with an icon; main: in the color of the game. */
export const GameButton = (p: { title: Str; icon?: IconName; onPress: () => void; main?: boolean; disabled?: MaybeSignal<boolean>; style?: Style<ViewStyle>; testID?: string }) => {
  const off = () => (p.disabled === undefined ? false : val(p.disabled));
  const color = () => (p.main ? '#ffffff' : theme().c.text);
  return (
    <View
      testID={p.testID} onPress={() => !off() && p.onPress()}
      style={{
        minHeight: 52, paddingHorizontal: 22, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, opacity: () => (off() ? 0.4 : 1),
        ...(p.main ? { backgroundColor: buttonColor, backgroundImage: buttonGradient, boxShadow: '0 6px 16px rgba(0,0,0,0.3)' } : { backgroundColor: col('bgElevated'), borderWidth: 1, borderColor: col('separator') }), ...p.style,
      }}
    >
      {p.icon && <Icon name={p.icon} size={22} color={color} />}
      <Text style={{ fontSize: 17, fontWeight: '600', color }}>{p.title}</Text>
    </View>
  );
};

/** Below the board: buttons with an icon, a name and perhaps a number. */
export const GameTools = (p: { items: { key: string; icon: IconName; label: Str; onPress: () => void; disabled?: () => boolean; count?: () => number; on?: () => boolean }[]; testID?: string }) => (
  <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8, paddingHorizontal: 12 }}>
    {p.items.map((item) => {
      const off = () => !!item.disabled?.();
      const color = () => theme().c[item.on?.() ? 'primary' : 'text'];
      return (
        <View
          testID={`${p.testID || 'tool'}-${item.key}`} onPress={() => !off() && item.onPress()}
          style={{ flexGrow: 1, flexBasis: 0, maxWidth: 92, height: 58, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 3, backgroundColor: col('bgElevated'), borderWidth: 1, borderColor: () => theme().c[item.on?.() ? 'primary' : 'separator'], opacity: () => (off() ? 0.4 : 1) }}
        >
          <Icon name={item.icon} size={22} color={color} />
          <Text numberOfLines={1} style={{ fontSize: 12, color }}>{item.label}</Text>
          {item.count && (() => (item.count!() > 0 ? <Badge count={item.count!} style={{ position: 'absolute', top: -5, right: -5 }} /> : null))}
        </View>
      );
    })}
  </View>
);

/** Numbers above the board, such as points, time, moves. */
export const GameStats = (p: { items: { label: Str; value: Str; testID?: string }[] }) => (
  <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 10 }}>
    {p.items.map((item) => (
      <View style={{ minWidth: 84, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 12, alignItems: 'center', backgroundColor: col('bgElevated') }}>
        <Text style={{ fontSize: 11, fontWeight: '600', color: col('textSecondary') }}>{() => val(item.label).toUpperCase()}</Text>
        <Text testID={item.testID} style={{ fontSize: 19, fontWeight: '800', color: col('text') }}>{item.value}</Text>
      </View>
    ))}
  </View>
);

/** The levels of a pack; note: below the number, such as the best time. */
export const LevelGrid = (p: { count: number; isOpen: (level: number) => boolean; note?: (level: number) => string | undefined; onOpen: (level: number) => void; testID?: string }) => (
  <Grid columns={() => 4} gap={12} style={{ padding: 16 }}>
    {Array.from({ length: p.count }, (_, i) => i + 1).map((level) => (
      <View
        testID={`${p.testID || 'level'}-${level}`} onPress={() => p.isOpen(level) && p.onOpen(level)}
        style={{ aspectRatio: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: () => (p.isOpen(level) ? buttonColor() : '#1c2130'), backgroundImage: () => (p.isOpen(level) ? buttonGradient() : lockedGradient) }}
      >
        {() =>
          p.isOpen(level) ? (
            <>
              <Text style={{ fontSize: 24, fontWeight: '800', color: '#ffffff' }}>{level}</Text>
              {p.note?.(level) && <Text style={{ fontSize: 11, fontWeight: '600', color: '#ffffffcc' }}>{p.note(level)}</Text>}
            </>
          ) : (
            <Icon name={icons.lock} size={24} color='#ffffff99' />
          )
        }
      </View>
    ))}
  </Grid>
);

// ---- the end of a level

/** Text with a dark outline: copies of it behind. */
const Outlined = (p: { text: Str; width: number; style: Style<TextStyle>; box?: Style<ViewStyle> }) => {
  const copy = (x: number, y: number) => <Text style={{ ...p.style, position: 'absolute', left: 0, right: 0, top: 0, translateX: x * p.width, translateY: y * p.width, color: '#000000' }}>{() => val(p.text)}</Text>;
  return (
    <View style={p.box}>
      {[copy(-1, -1), copy(1, -1), copy(-1, 1), copy(1, 1)]}
      <Text style={p.style}>{() => val(p.text)}</Text>
    </View>
  );
};

/** Gold with a glow and confetti. Children: buttons. */
export const GamePassed = (p: { top?: Str; title: Str; lines?: Str[]; testID?: string; children?: Child }) => {
  const [shown, setShown] = createSignal(false);
  let particles: ParticlesHandle | undefined;
  const timer = setTimeout(() => {
    setShown(true);
    particles?.burst();
  }, 30);
  onCleanup(() => clearTimeout(timer));
  return (
    <View style={fill} catchTouches testID={p.testID}>
      <View style={{ ...fill, backgroundColor: '#F9C33E', backgroundImage: 'linear-gradient(135deg, #FFE066 0%, #F5A623 100%)' }} />
      <View style={{ ...fill, alignItems: 'center', justifyContent: 'center' }} pointerEvents='none'>
        <Canvas
          style={{ width: 420, height: 420 }}
          draw={(ctx, { width }) => {
            const r = width / 2;
            const glow = ctx.createRadialGradient(r, r, 0, r, r, r);
            for (const [at, color] of [[0, '#ffffff'], [0.2, '#ffe664'], [0.5, '#ffc80066'], [0.7, '#ffc80000']] as const) glow.addColorStop(at, color);
            ctx.fillStyle = glow;
            ctx.fillRect(0, 0, width, width);
          }}
        />
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <View transition={420} style={{ alignItems: 'center', opacity: () => (shown() ? 1 : 0), scale: () => (shown() ? 1 : 0.7) }}>
          {p.top && <Outlined text={p.top} width={1} style={{ fontSize: 24, fontWeight: 'bold', color: '#ffffff' }} box={{ marginBottom: 30 }} />}
          <Outlined text={() => val(p.title).toUpperCase()} width={2} style={{ fontSize: 40, lineHeight: 44, fontWeight: '900', color: '#ffe699', textAlign: 'center' }} box={{ marginBottom: 30 }} />
          {p.lines?.map((text) => <Outlined text={text} width={1} style={{ fontSize: 20, fontWeight: 'bold', color: '#ffffff', textAlign: 'center' }} box={{ marginVertical: 8 }} />)}
        </View>
        {p.children && <View style={{ marginTop: 40, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14 }}>{p.children}</View>}
      </View>
      <Particles ref={(h) => (particles = h)} />
    </View>
  );
};

// ---- settings

const Page = (p: { game: Game; title: Str; testID: string; children?: Child }) => (
  <Screen grouped testID={p.testID} header={<GameHeader title={p.title} game={p.game} onBack={() => void router.back()} />}>
    {p.children}
  </Screen>
);
const Check = (p: { on: () => boolean }) => <View style={{ width: 20 }}>{() => p.on() && <Icon name={icons.check} size={20} color={col('primary')} />}</View>;

// dark_coffee -> Dark Coffee
const words = (name: string) => name.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
export const themeName = (name: string) =>
  name === 'system' ? t('ln.themeSystem', 'System') : name === 'light' || name === 'dark' ? t(`settings.theme_${name}`, `${words(name)} Mode`) : t(`settings.bg_${name}`, words(name));

const Settings = (p: { game: Game }) => {
  const g = p.game;
  const open = (page: string) => {
    g.play('click');
    router.push(`/settings/${page}`);
  };
  const link = (url: string) => {
    g.play('click');
    openURL(url).catch(() => Toast.error(url));
  };
  const links = { privacy: 'https://uuware.com/privacy.html', terms: 'https://uuware.com/terms.html', ...g.links };
  return (
    <Page game={g} title={tr('settings.title', 'Settings')} testID='settings-page'>
      <Section title={tr('settings.pref_group', 'Preferences')}>
        <Row label={tr('settings.language', 'Language')} value={() => languages.find((l) => l.code === lang())?.name ?? lang()} icon={icons.languages} iconColor='#007AFF' onPress={() => open('language')} testID='settings-language' />
        <Row label={tr('settings.theme', 'Theme')} value={() => themeName(themePref())} icon={icons.palette} iconColor='#5856D6' onPress={() => open('theme')} testID='settings-theme' />
        {g.music && <Row label={tr('settings.music', 'Music')} icon={icons.music} iconColor='#FF2D55' right={<Switch value={g.musicOn} onValueChange={g.setMusic} testID='settings-music' />} />}
        {g.music?.styles && <Row label={g.music.stylesTitle ?? tr('settings.music_style', 'Music Style')} value={() => g.music!.styles!.find((s) => s.id === g.music!.style?.())?.name() ?? ''} icon={icons.audioWaveform} iconColor='#0284c7' onPress={() => open('music')} testID='settings-music-style' />}
        <Row label={tr('settings.sound', 'Sound')} icon={icons.volume2} iconColor='#FF9500' right={<Switch value={g.sound} onValueChange={(on) => (g.setSound(on), g.play('click'))} testID='settings-sound' />} />
        <Row label={tr('settings.vibrate', 'Vibration')} icon={icons.vibrate} iconColor='#34C759' right={<Switch value={g.vibration} onValueChange={g.setVibration} testID='settings-vibrate' />} />
      </Section>
      {g.settings?.()}
      <Section title={tr('settings.app_group', 'Application & Legal')}>
        {g.share && <Row label={tr('settings.share_app', 'Share App')} icon={icons.shareNodes} iconColor='#34C759' onPress={g.share} testID='settings-share' />}
        <Row label={tr('settings.privacy', 'Privacy Policy')} icon={icons.shield} iconColor='#32ADE6' right={<Icon name={icons.externalLink} size={16} color={col('textTertiary')} />} chevron={false} onPress={() => link(links.privacy)} />
        <Row label={tr('settings.terms', 'Terms of Use')} icon={icons.file} iconColor='#FF9500' right={<Icon name={icons.externalLink} size={16} color={col('textTertiary')} />} chevron={false} onPress={() => link(links.terms)} />
        <Row label={tr('settings.support', 'Customer Support')} icon={icons.messageCircle} iconColor='#AF52DE' right={<Icon name={icons.externalLink} size={16} color={col('textTertiary')} />} chevron={false} onPress={() => link(`mailto:${links.support ?? 'support@uuware.com'}?subject=${encodeURIComponent(g.title())}`)} />
      </Section>
      <Section title={tr('settings.about_group', 'About & Credits')}>
        <Row label={tr('settings.about_lupine', 'About Lupine Games')} icon={icons.pawPrint} iconColor='#007AFF' onPress={() => open('about')} testID='settings-about' />
      </Section>
    </Page>
  );
};

const Languages = (p: { game: Game }) => (
  <Page game={p.game} title={tr('settings.change_language', 'Change Language')} testID='settings-language-page'>
    <Section title={tr('settings.available_languages', 'Available Languages')}>
      {languages.map((l) => <Row label={l.name} right={<Check on={() => l.code === lang()} />} chevron={false} onPress={() => (p.game.play('click'), setLang(l.code), router.back())} testID={`lang-${l.code}`} />)}
    </Section>
  </Page>
);

const Themes = (p: { game: Game }) => {
  const row = (name: string) => {
    const [bg, text] = presetColors(name) || [themes[name]?.c.bg, themes[name]?.c.text];
    return (
      <Row
        label={() => themeName(name)} chevron={false} onPress={() => (p.game.play('click'), setThemePref(name))} testID={`theme-${name}`}
        right={
          <>
            <Check on={() => themePref() === name} />
            {bg && (
              <View style={{ width: 26, height: 26, borderRadius: 7, backgroundColor: bg, borderWidth: 1, borderColor: text + '55', alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: text }} />
              </View>
            )}
          </>
        }
      />
    );
  };
  return (
    <Page game={p.game} title={tr('settings.theme', 'Theme')} testID='settings-theme-page'>
      <Section title={tr('settings.appearance', 'Appearance')}>{['system', 'light', 'dark'].map(row)}</Section>
      <Section title={tr('settings.light_palettes', 'Light Themes')}>{themePresets('light').map(row)}</Section>
      <Section title={tr('settings.dark_palettes', 'Dark Themes')}>{themePresets('dark').map(row)}</Section>
    </Page>
  );
};

const MusicPage = (p: { game: Game }) => {
  const m = p.game.music!;
  const pick = (id: string) => {
    m.setStyle?.(id);
    p.game.setMusic(true);
  };
  return (
    <Page game={p.game} title={m.stylesTitle ?? tr('settings.music_style', 'Music Style')} testID='settings-music-page'>
      <Section title={m.stylesHeading ?? tr('settings.available_styles', 'Styles')}>{m.styles!.map((s) => <Row label={s.name} right={<Check on={() => s.id === m.style?.()} />} chevron={false} onPress={() => pick(s.id)} testID={`music-${s.id}`} />)}</Section>
      <Section>
        {m.next && <Row label={tr('settings.next_song', 'Next Song')} icon={icons.music} iconColor='#FF2D55' chevron={false} onPress={() => m.next!()} testID='music-next' />}
        {m.setVolume && <Row label={tr('settings.music_volume', 'Music Volume')} icon={icons.volume2} iconColor='#FF9500' chevron={false} right={<Slider value={m.volume ?? (() => 1)} min={0} max={1} onValueChange={m.setVolume} style={{ width: 150 }} testID='music-volume' />} />}
      </Section>
    </Page>
  );
};

const About = (p: { game: Game }) => {
  const website = p.game.links?.website ?? 'https://uuware.com/';
  const point = ([title, desc]: string[], i: number) => (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Icon name={icons.check} size={16} color='#34c759' />
      <Text style={{ flex: 1, fontSize: 13, lineHeight: 19, color: col('text') }}><Text style={{ fontWeight: '700' }}>{tr(`about.lupine_p${i + 1}_title`, title)}</Text> {tr(`about.lupine_p${i + 1}_desc`, desc)}</Text>
    </View>
  );
  return (
    <Page game={p.game} title={tr('settings.about_lupine', 'About Lupine Games')} testID='settings-about-page'>
      <View style={{ padding: 16, gap: 14 }}>
        <View style={{ alignItems: 'center', gap: 6, paddingVertical: 18 }}>
          <View style={{ width: 76, height: 76, borderRadius: 20, marginBottom: 6, backgroundColor: '#0284c7', alignItems: 'center', justifyContent: 'center' }}><Icon name={icons.pawPrint} size={42} color='#ffffff' /></View>
          <T kind='title'>Lupine Games</T>
          <T kind='secondary' style={{ fontSize: 13 }}>{tr('about.lupine_subtitle', 'Clean • Minimalist • Brain-Challenging')}</T>
        </View>
        <Card style={{ gap: 12 }}>
          <T style={{ fontSize: 14, lineHeight: 22 }}>{tr('about.lupine_desc', 'Discover our collection of clean, minimalist, and highly addictive puzzle games designed to relax your mind and challenge your brain.')}</T>
          <Line />
          {[
            ['Thoughtful Puzzles:', 'Elegant mechanics with carefully balanced difficulty curves.'],
            ['Distraction-Free:', 'Zero noisy popups, zero forced interruptions. Pure focus.'],
            ['100% Privacy-First:', 'Game progress runs strictly on your device without unnecessary tracking.'],
          ].map(point)}
        </Card>
        <Card onPress={() => void openURL(website).catch(() => Toast.error(website))} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View>
            <T style={{ fontSize: 14, fontWeight: '600' }}>{tr('about.official_website', 'Official Website')}</T>
            <T kind='caption'>{website}</T>
          </View>
          <Icon name={icons.externalLink} size={16} color={col('textSecondary')} />
        </Card>
        <View style={{ alignItems: 'center', gap: 3 }}>{Object.entries({ crafted: 'Engineered with ❤️ by UUWare Games', powered: 'Powered by Lupine.js Framework', copyright: 'Copyright © 2026 UUWare. All rights reserved.' }).map(([x, text]) => <T kind='caption'>{tr(`about.credits_${x}`, text)}</T>)}</View>
      </View>
    </Page>
  );
};

/** The routes of the settings: <Pages routes={[...own, ...settingsRoutes(game)]} />, router.push('/settings'). */
export const settingsRoutes = (game: Game) => [
  { path: '/settings', page: () => <Settings game={game} /> },
  { path: '/settings/language', page: () => <Languages game={game} /> },
  { path: '/settings/theme', page: () => <Themes game={game} /> },
  { path: '/settings/music', page: () => <MusicPage game={game} /> },
  { path: '/settings/about', page: () => <About game={game} /> },
];

/** Rules: pages of text with pictures. */
export const HowToPlay = (p: { game: Game; title?: Str; items: { title?: Str; text: Str; picture?: Child }[] }) => (
  <GamePage testID='how-to-play'>
    <GameHeader title={p.title ?? tr('common.how_to_play', 'How to Play')} game={p.game} onBack={() => void router.back()} />
    <ScrollView style={{ flex: 1 }}>
      <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', padding: 16, gap: 14, paddingBottom: () => insets().bottom + 16 }}>
        {p.items.map((item) => (
          <Card style={{ gap: 10 }}>
            {item.title && <T kind='subtitle'>{item.title}</T>}
            {item.picture}
            <T style={{ lineHeight: 22 }}>{item.text}</T>
          </Card>
        ))}
      </View>
    </ScrollView>
  </GamePage>
);
