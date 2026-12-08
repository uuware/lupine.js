import { act, check, click, drag, exists, openGroup, shot, showDemo, sleep, text, type, until } from '../tester';

export const testPages = async () => {
  await openGroup('pages');

  // ---- sign in
  await showDemo('page-login');
  await click('login-send', 300);
  check('Login: the fields are checked', exists('login-mail-error') && exists('login-password-error'));
  await type('login-mail', 'ada@example.com');
  await type('login-password', 'wrong');
  await click('login-send');
  check('Login: the answer of the server', await until(() => text('login-password-error').startsWith('Wrong password'), 2000), true);
  await shot('page-login');
  await click('login-forgot', 300);
  check('Forgot password: its page', exists('forgot-mail'));
  await type('forgot-mail', 'ada@example.com');
  await click('forgot-send');
  check('Forgot password: sent', await until(() => exists('forgot-sent'), 2000), true);
  await shot('page-forgot');
  await click('forgot-back', 300);
  await click('login-register', 300);
  check('Register: its page', exists('register-name'));
  await type('register-name', 'Grace');
  await type('register-mail', 'grace@example.com');
  await type('register-password', 'secret123');
  await type('register-again', 'secret12');
  act('register-again', 'blur');
  await click('register-send', 300);
  check('Register: not the same password', exists('register-again-error'));
  await click('register-terms');
  await shot('page-register');
  await click('register-back', 300);
  check('Login: back', exists('login-mail'));

  // ---- settings
  await showDemo('page-settings');
  act('settings-notify', 'toggle');
  await sleep(150);
  check('Settings: a switch', text('settings-value'), 'quiet silent');
  await click('settings-signout', 600);
  await click('dialog-ok', 600);
  check('Settings: signed out after asking', text('settings-value'), 'quiet silent out');
  await shot('page-settings');

  // ---- profile
  await showDemo('page-profile');
  check('Profile: the name', text('profile-name'), 'Ada Lovelace');
  await shot('page-profile');
};

export const testPlayers = async () => {
  await openGroup('media');
  await showDemo('audio-player');
  check('AudioPlayer: decoded', await until(() => text('player-duration') === '0:07', 3000), true);
  await click('player-play', 1300);
  check('AudioPlayer: plays', text('player-time'), (s: string) => s === '0:01' || s === '0:02');
  await click('player-mute');
  await click('player-play');
  const at = text('player-time');
  await sleep(1200);
  check('AudioPlayer: paused', text('player-time'), at);
  const w = Number(act('player-seek', 'width'));
  await click('player-play');
  // a tap at the middle of the track: there
  await drag('player-seek', [w / 2, 20], [w / 2 + 1, 20], { steps: 1 });
  await sleep(300);
  check('AudioPlayer: seek', text('player-time'), (s: string) => s === '0:03' || s === '0:04');
  await shot('audio-player');
  await click('player-play');

  // ---- VideoPlayer (onLoad duration, onProgress, seek)
  await showDemo('video-player');
  check('VideoPlayer: the duration (2 s)', await until(() => text('vp-duration') === '0:02', 8000) || text('vp-duration'));
  await click('vp-play', 200);
  check('VideoPlayer: plays, the time goes on', await until(() => text('vp-time') === '0:01', 4000) || text('vp-time'));
  await shot('video-player');
  await click('vp-play');
};
