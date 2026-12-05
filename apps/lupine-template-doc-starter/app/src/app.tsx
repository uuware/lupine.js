import { PressApp } from 'lupine.press/native';
// made by lupine-build (and lupine-native) from the files of app/markdown: "markdownEntryPoints" of lupine.json
import { markdownConfig } from './markdown-built/markdown-config';

/** The site: a home page, pages with a sidebar, languages, light and dark themes. */
export const App = () => <PressApp data={markdownConfig} />;
