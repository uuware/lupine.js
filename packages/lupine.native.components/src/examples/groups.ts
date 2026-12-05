import type { ExampleGroup } from './types';
import * as icons from 'lupine.core/icons';
import { animation } from './animation';
import { charts } from './charts';
import { data } from './data';
import { forms, pickers } from './forms';
import { games } from './game';
import { lists } from './lists';
import { layout, nav } from './nav';
import { overlays } from './overlays';

/** The examples of lupine.native.components, with their tests. */
export const exampleGroups: ExampleGroup[] = [
  { id: 'forms', name: 'Controls and forms', icon: icons.edit, color: '#1677ff', examples: forms },
  { id: 'pickers', name: 'Pickers', icon: icons.calendar, color: '#ff9500', examples: pickers },
  { id: 'overlays', name: 'Overlays', icon: icons.layers, color: '#5e5ce6', examples: overlays },
  { id: 'lists', name: 'Lists', icon: icons.list, color: '#34c759', examples: lists },
  { id: 'animation', name: 'Animation', icon: icons.star, color: '#ff2d55', examples: animation },
  { id: 'nav', name: 'Navigation', icon: icons.menu, color: '#0a84ff', examples: nav },
  { id: 'layout', name: 'Layout', icon: icons.grid, color: '#30b0c7', examples: layout },
  { id: 'data', name: 'Data', icon: icons.file, color: '#8e6f3e', examples: data },
  { id: 'charts', name: 'Charts', icon: icons.sun, color: '#00a86b', examples: charts },
  { id: 'game', name: 'Games', icon: icons.heart, color: '#5e5ce6', examples: games },
];
