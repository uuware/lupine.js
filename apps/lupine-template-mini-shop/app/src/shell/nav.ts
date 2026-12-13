import { NavItem, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { shop } from '../shop.config';

/** The tabs. key: the path of the tab. Book only when the shop has services. */
export const navItems: NavItem[] = [
  { key: '/', label: tr('nav.home', 'Home'), icon: icons.home, testID: 'tab-home' },
  { key: '/order', label: tr('nav.order', 'Order'), icon: icons.coffee, testID: 'tab-order' },
  ...(shop.services.length ? [{ key: '/booking', label: tr('nav.booking', 'Book'), icon: icons.calendar, testID: 'tab-booking' }] : []),
  { key: '/mine', label: tr('nav.mine', 'Mine'), icon: icons.user, testID: 'tab-mine' },
];
