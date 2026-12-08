import { measureText } from 'lupine.native.core';
import { act, check, click, exists, openGroup, shot, showDemo, text } from '../tester';

export const testDisplay = async () => {
  await openGroup('display');
  check('Badge: a count', text('badge-bell-text'), '5');
  await click('badge-more', 100);
  check('Badge: changes', text('badge-bell-text'), '6');
  check('Badge: 0 shows nothing', exists('badge-zero-badge'), false);
  // on a small view: as wide as its text (not cut)
  const fits = (id: string, label: string) => act(`${id}-text`, 'fits') !== false && Number(act(`${id}-badge`, 'width')) >= Math.ceil(measureText(label, '700 11px sans-serif').width) + 8;
  check('Badge: max, as wide as 99+', text('badge-max-text') === '99+' && fits('badge-max', '99+'));
  check('Badge: text, as wide as it', text('badge-new-text') === 'new' && fits('badge-new', 'new'));
  check('Badge: dot (a signal), no text', exists('badge-dot-badge') && !exists('badge-dot-text'));
  await click('badge-dot-toggle', 150);
  check('Badge: dot false, the count', text('badge-dot-text'), '3');
  await click('badge-dot-toggle', 150);
  check('Badge: dot again', exists('badge-dot-badge') && !exists('badge-dot-text'));
  await click('badge-clear', 100);
  check('Badge: read, gone', exists('badge-bell-badge'), false);
  await shot('display-badge', 300);
  await showDemo('avatar');
  check('AvatarGroup: +3', text('avatars-more-text'), '+3');
  check('Avatar: a state', exists('avatar-photo-status'), true);
  await shot('display-avatar', 800);
  await showDemo('tag');
  await click('tag-web-close', 100);
  check('Tag: closed', text('tags-value'), 'design mobile');
  await showDemo('alert');
  check('Alert', text('alert-error-title'), 'Payment failed');
  await click('alert-error-close', 100);
  check('Alert: closed', exists('alert-error'), false);
  await click('alert-again', 100);
  check('Alert: again', exists('alert-error'), true);
  await shot('display-alert', 300);
};
