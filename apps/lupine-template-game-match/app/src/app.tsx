import { createEffect, onBack, untrack, View } from 'lupine.native.core';
import { col, EmptyView, OverlayHost, Pages, Route, syncAppearance, t, Toast } from 'lupine.native.components';
import { GameHeader, GamePage, settingsRoutes } from 'lupine.native.components/game';
import * as icons from 'lupine.core/icons';
import { game } from './game';
import { Home, Levels, Rules } from './pages/home';
import { Play } from './pages/play';

const routes: Route[] = [
  { path: '/levels', page: () => <Levels /> },
  { path: '/play/:which', page: ({ which }) => <Play which={which} /> },
  { path: '/how-to-play', page: () => <Rules /> },
  ...settingsRoutes(game),
];

export const App = () => {
  untrack(syncAppearance); // before the first control is created
  createEffect(syncAppearance);
  let last = 0;
  onBack(() => {
    if (Date.now() - last < 2000) return false;
    last = Date.now();
    Toast.info(t('kit.press_back_exit', 'Press again to exit the app.'));
  });
  return (
    <View style={{ flex: 1, backgroundColor: col('bg') }}>
      <Pages
        tabs={[{ path: '/', page: Home }]} routes={routes}
        notFound={() => (
          <GamePage>
            <GameHeader game={game} />
            <EmptyView icon={icons.search} title='404' />
          </GamePage>
        )}
      />
      <OverlayHost />
    </View>
  );
};
