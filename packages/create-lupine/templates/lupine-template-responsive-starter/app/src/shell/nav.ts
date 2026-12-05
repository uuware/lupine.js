import { NavItem, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { finance, tools } from './icons';

/** The tabs, in the tab bar and in the side menu. key: the path of the tab. */
export const navItems: NavItem[] = [
  { key: '/', label: tr('nav.notes', 'Notes'), icon: icons.file, testID: 'tab-notes' },
  { key: '/finance', label: tr('nav.finance', 'Finance'), icon: finance, testID: 'tab-finance' },
  { key: '/about', label: tr('nav.about', 'About'), icon: icons.info, raised: true, testID: 'tab-about' },
  { key: '/tools', label: tr('nav.tools', 'Tools'), icon: tools, testID: 'tab-tools' },
  { key: '/mine', label: tr('nav.mine', 'Mine'), icon: icons.user, testID: 'tab-mine' },
];
