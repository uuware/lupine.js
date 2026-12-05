import { runApp } from 'lupine.native.core/web';
import { serverRequest, View } from 'lupine.native.core';
import { BenchApp, run, start as startBench } from './bench';

// The web version. lupine-native web starts it in document.body.
export const start = (container: HTMLElement) => {
  let dispose = () => {};
  startBench((App) => void (dispose = runApp(App, container)));
  return () => dispose();
};

/** The app as the page of the site (web/src/index.tsx: pageRouter.use('*', AppPage, { keep: true })); it measures in the browser. */
export const AppPage = () => {
  if (!serverRequest()) run();
  return (
    <View style={{ height: '100%' }}>
      <BenchApp />
    </View>
  );
};
