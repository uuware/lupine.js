import type { ExampleGroup } from './types';
import * as icons from 'lupine.core/icons';
import { actionsDisplay, actionsForms, actionsNav, actionsOverlays } from './actions';
import { animation } from './animation';
import { charts } from './charts';
import { chartsMore } from './charts/more';
import { chat } from './chat';
import { data } from './data';
import { tableMore } from './data/table-more';
import { display } from './display';
import { displayMore } from './display/more';
import { displayFiles } from './display/files';
import { actionsToggle } from './actions/toggle';
import { formsPhone } from './forms/phone';
import { formsFloating } from './forms/floating';
import { chatMore, displayDiff, formsSurvey } from './chat/more';
import { mediaAttachment } from './media/attachment';
import { dataBoard, dataFilters, listsGrid } from './data/board';
import { dataSchedule } from './data/schedule';
import { effects, effectsDisplay } from './effects';
import { formsMore } from './forms/more';
import { pickersMore } from './forms/range';
import { media } from './media';
import { forms, pickers } from './forms';
import { games } from './game';
import { iconExamples, IconPanel } from './icons';
import { inputsDisplay, inputsForms, inputsPickers } from './inputs';
import { lists } from './lists';
import { lines, LinesPanel } from './lines';
import { layout, nav } from './nav';
import { overlays } from './overlays';
import { pages } from './pages';
import { players } from './pages/players';
import { structureForms, structureLayout, structureMedia } from './structure';
import { partsDisplay, partsForms, partsNav, partsOverlays, partsPickers } from './parts';

/** The examples of lupine.native.components, with their tests. */
export const exampleGroups: ExampleGroup[] = [
  { id: 'forms', name: 'Controls and forms', icon: icons.pencil, color: '#1677ff', examples: [...forms, ...formsMore, ...structureForms, ...actionsForms, ...formsFloating, ...actionsToggle, ...formsPhone, ...formsSurvey, ...inputsForms, ...partsForms] },
  { id: 'icons', name: 'Icons', icon: icons.star, color: '#f59f00', examples: iconExamples, header: IconPanel },
  { id: 'pickers', name: 'Pickers', icon: icons.calendar, color: '#ff9500', examples: [...pickers, ...pickersMore, ...inputsPickers, ...partsPickers] },
  { id: 'overlays', name: 'Overlays', icon: icons.layers, color: '#5e5ce6', examples: [...overlays, ...actionsOverlays, ...partsOverlays] },
  { id: 'lists', name: 'Lists', icon: icons.list, color: '#34c759', examples: [...lists, ...listsGrid] },
  { id: 'animation', name: 'Animation', icon: icons.star, color: '#ff2d55', examples: [...animation, ...effects] },
  { id: 'lines', name: 'Decorative lines', icon: icons.sparkles, color: '#ff6b00', examples: lines, header: LinesPanel },
  { id: 'nav', name: 'Navigation', icon: icons.menu, color: '#0a84ff', examples: [...nav, ...actionsNav, ...partsNav] },
  { id: 'layout', name: 'Layout', icon: icons.grid, color: '#30b0c7', examples: [...layout, ...structureLayout] },
  { id: 'display', name: 'Display', icon: icons.tag, color: '#e8590c', examples: [...display, ...displayMore, ...displayFiles, ...displayDiff, ...actionsDisplay, ...effectsDisplay, ...inputsDisplay, ...partsDisplay] },
  { id: 'media', name: 'Media and files', icon: icons.image, color: '#0c8599', examples: [...media, ...structureMedia, ...mediaAttachment, ...players] },
  { id: 'data', name: 'Data', icon: icons.file, color: '#8e6f3e', examples: [...data, ...dataFilters, ...dataBoard, ...dataSchedule, ...tableMore] },
  { id: 'charts', name: 'Charts', icon: icons.sun, color: '#00a86b', examples: [...charts, ...chartsMore] },
  { id: 'chat', name: 'Chat and AI', icon: icons.messageCircle, color: '#7048e8', examples: [...chat, ...chatMore] },
  { id: 'pages', name: 'Pages', icon: icons.layoutTemplate, color: '#d6336c', examples: pages },
  { id: 'game', name: 'Games', icon: icons.heart, color: '#5e5ce6', examples: games },
];
