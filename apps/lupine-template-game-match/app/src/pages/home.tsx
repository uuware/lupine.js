import { insets, ScrollView, Text, View } from 'lupine.native.core';
import { col, IconButton, router, T, tr } from 'lupine.native.components';
import { GameButton, GameHeader, GamePage, HowToPlay, LevelGrid } from 'lupine.native.components/game';
import * as icons from 'lupine.core/icons';
import { config } from '../game.config';
import { game, go, L, levelTitle, progress, starText } from '../game';
import { isDailyDone, levelCount } from './play';

/** a few tiles fanned out, as a picture of the game */
const Fan = () => (
  <View style={{ height: 120, width: 220, alignItems: 'center', justifyContent: 'center' }}>
    {[0, 1, 2, 3, 4].map((i) => {
      const k = config.tiles[i % config.tiles.length];
      return (
        <View
          style={{
            position: 'absolute', width: 62, height: 64, borderRadius: 13, borderWidth: 3, borderColor: k.color, backgroundColor: '#fffaf0',
            alignItems: 'center', justifyContent: 'center', translateX: (i - 2) * 34, translateY: Math.abs(i - 2) * 9, rotate: (i - 2) * 9, boxShadow: '0 5px 0 rgba(0,0,0,0.25)',
          }}
        >
          <Text style={{ fontSize: 32 }}>{k.face}</Text>
        </View>
      );
    })}
  </View>
);

export const Home = () => {
  const next = () => progress.next('levels', levelCount) ?? levelCount;
  return (
    <GamePage testID='page-home'>
      <GameHeader plain right={<IconButton name={icons.settings} size={24} testID='home-settings' onPress={() => go('/settings')} />} />
      <ScrollView showsIndicator={false} style={{ flex: 1 }}>
        <View style={{ minHeight: '100%', alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 24, paddingBottom: () => insets().bottom + 24 }}>
          <Fan />
          <Text style={{ fontSize: 38, fontWeight: '900', color: col('text'), marginTop: 8 }}>{() => L(config.title)}</Text>
          <T kind='secondary' testID='home-stars'>{() => `★ ${progress.stars()} · ${progress.count('levels', levelCount)}/${levelCount}`}</T>
          <View style={{ width: '100%', maxWidth: 320, gap: 12, marginTop: 16 }}>
            <GameButton testID='home-play' main icon={icons.play} title={() => levelTitle(next())} onPress={() => go(`/play/${next()}`)} />
            <GameButton testID='home-daily' icon={icons.calendar} title={() => tr('home.daily', 'Daily Challenge')() + (isDailyDone() ? ' ✓' : '')} onPress={() => go('/play/daily')} />
            <GameButton testID='home-levels' icon={icons.grid3x3} title={tr('home.levels', 'Levels')} onPress={() => go('/levels')} />
            <GameButton testID='home-help' icon={icons.circleHelp} title={tr('common.how_to_play', 'How to Play')} onPress={() => go('/how-to-play')} />
          </View>
        </View>
      </ScrollView>
    </GamePage>
  );
};

export const Rules = () => (
  <HowToPlay
    game={game}
    items={[
      { title: tr('help.take_title', 'Take a tile'), text: tr('help.take', 'Tap a tile that nothing lies on: it goes into the tray below. Dark tiles are covered by others.') },
      { title: tr('help.three_title', 'Three alike'), text: tr('help.three', 'Three alike in the tray leave it. When all seven places of the tray are taken, the game is lost.') },
      { title: tr('help.tools_title', 'Helpers'), text: tr('help.tools', 'Undo puts the last tile back, Shuffle mixes the pictures of the board, Move out puts three tiles of the tray above it, where you can take them later. Without helpers a level gets three stars.') },
      { title: tr('help.daily_title', 'Every day'), text: tr('help.daily', 'The challenge of the day is new every day and the same for everybody. A full tray can be cleared once by sharing the game.') },
    ]}
  />
);

export const Levels = () => (
  <GamePage testID='page-levels'>
    <GameHeader title={tr('home.levels', 'Levels')} game={game} onBack={() => void router.back()} />
    <ScrollView style={{ flex: 1 }}>
      <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        <LevelPicker />
      </View>
    </ScrollView>
  </GamePage>
);

const LevelPicker = () => (
  <LevelGrid
    count={levelCount} isOpen={(l) => progress.isOpen('levels', l, levelCount)}
    note={(l) => {
      const best = progress.best('levels', l);
      return best ? starText(best.stars ?? 1) : undefined;
    }}
    onOpen={(l) => go(`/play/${l}`)}
  />
);
