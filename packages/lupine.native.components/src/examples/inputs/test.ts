import { act, check, click, drag, exists, openGroup, shot, showDemo, sleep, text, touch, type, until } from '../tester';

const width = (id: string) => Number(act(id, 'width'));
const tap = async (id: string, x: number, y: number) => {
  touch(id, 'start', x, y);
  touch(id, 'end', x, y);
  await sleep(80);
};

export const testInputsForms = async () => {
  await openGroup('forms');

  // ---- NumberKeyboard
  await showDemo('numkeys');
  for (const k of ['1', 'dot', '2', '5', '9', 'delete']) await click(`nk-${k}`, 30);
  check('NumberKeyboard: digits, point, 2 decimals, delete', text('nk-value'), '1.2');
  await click('nk-pin', 500);
  check('KeypadField: a sheet', await until(() => exists('nk-pin-sheet-keys-1'), 2000), true);
  for (const k of ['1', '2', '3', '4']) await click(`nk-pin-sheet-keys-${k}`, 30);
  check('KeypadField: secure', text('nk-pin-sheet-value'), '••••');
  await shot('number-keyboard-sheet', 300);
  await click('nk-pin-sheet-keys-done', 500);
  check('KeypadField: done', text('nk-pin-value'), '1234');
  check('KeypadField: dots in the field', text('nk-pin-text'), '••••');

  // ---- MaskInput
  await showDemo('mask-input');
  check('MaskInput: a value', text('mask-card'), '4242 4242 4242 4242');
  await type('mask-phone', '5551234567');
  check('MaskInput: formatted', await until(() => text('mask-phone') === '(555) 123-4567', 1000) && text('mask-phone'), '(555) 123-4567');
  check('MaskInput: raw', text('mask-phone-raw'), 'raw: 5551234567');
  await type('mask-date', '12312026');
  check('MaskInput: a date', await until(() => text('mask-date') === '12/31/2026', 1000) && text('mask-date'), '12/31/2026');
  await shot('mask-input', 300);

  // ---- Select: groups, tags
  await showDemo('select-groups');
  await click('sg', 500);
  check('Select: group headers', await until(() => exists('sg-group-1'), 2000) && text('sg-group-1'), 'VEGETABLES');
  await shot('select-groups', 300);
  await click('sg-kale', 500);
  check('Select: in a group', text('sg-text'), 'Kale');
  check('Select: tags', exists('sg-tags-remove-banana') && exists('sg-tags-remove-kale'), true);
  await click('sg-tags-remove-banana', 200);
  check('Select: a tag removed', text('sg-tags-value'), 'kale');
  await click('sg-tags', 500);
  await until(() => exists('sg-tags-rice'), 2000);
  await click('sg-tags-rice');
  await click('sg-tags-sheet-done', 500);
  check('Select: tags, several', text('sg-tags-value'), 'kale,rice');

  // ---- TreeSelect
  await showDemo('tree-select');
  check('TreeSelect: the label of the value', text('ts-text'), 'Shanghai');
  await click('ts', 500);
  check('TreeSelect: opened to the value', await until(() => exists('ts-tree-sh'), 2000), true);
  await click('ts-tree-jp', 500);
  check('TreeSelect: one node', text('ts-text'), 'Japan');
  check('TreeSelect: a whole group is one tag', exists('ts-many-remove-eu') && exists('ts-many-remove-jp') && !exists('ts-many-remove-fr'), true);
  await click('ts-many-remove-eu', 200);
  check('TreeSelect: a group tag removed', text('ts-many-value'), 'jp');
  await click('ts-many', 500);
  await until(() => exists('ts-many-tree-check-cn'), 2000);
  await click('ts-many-tree-check-cn');
  await shot('tree-select', 300);
  await click('ts-many-sheet-done', 500);
  check('TreeSelect: checking a node checks its children', text('ts-many-value'), 'jp,bj,sh');

  // ---- CheckboxGroup, cards
  await showDemo('checkbox-group');
  await click('cbg-ts');
  check('CheckboxGroup: min', text('cbg-value'), 'ts');
  await click('cbg-rust');
  await click('cbg-go');
  check('CheckboxGroup: max', text('cbg-value'), 'ts,rust');
  await click('rcards-team');
  await click('rcards-company');
  await click('ccards-support');
  check('RadioCard, CheckboxCard', text('cards-value'), 'team support');
  await shot('choice-cards', 300);

  // ---- MarkSlider, RangeSlider marks
  await showDemo('mark-slider');
  const w = width('ms');
  await drag('ms', [w / 2, 20], [w, 20]);
  check('MarkSlider: dragged', text('ms-value'), '100');
  await tap('ms', w * 0.31, 20);
  check('MarkSlider: a tap, step', text('ms-value'), '30');
  check('MarkSlider: marks', text('ms-mark-50'), '50%');
  await tap('ms-range', 5, 20);
  check('RangeSlider: marks, the nearer thumb', text('ms-range-value'), '0 – 60');
  check('RangeSlider: a mark label', text('ms-range-mark-100'), '$100');
  await shot('slider-marks', 300);

  // ---- Knob
  await showDemo('knob');
  await drag('knob', [48, 70], [48, 20]);
  check('Knob: dragged up', text('knob-values'), '55 0');
  await tap('knob-turn', 79, 40);
  check('Knob: turn', text('knob-values'), '55 33');
  await shot('knob', 300);

  // ---- Stars
  await showDemo('stars-more');
  await click('half-4');
  check('Stars: a whole star', text('half-value'), '4');
  await click('half-3.5');
  check('Stars: half', text('half-value'), '3.5');
  await click('hearts-5');
  check('Stars: hearts', text('hearts-value'), '5');
  act('ro-1', 'click'); // readonly: nothing to press
  await sleep(80);
  check('Stars: readonly', text('half-value'), '3.5');

  // ---- Signature
  await showDemo('signature');
  await drag('sign-pad', [40, 110], [220, 60], { steps: 10 });
  check('Signature: a stroke', text('sign-out'), '1 strokes');
  await click('sign-svg');
  check('Signature: SVG path', text('sign-out'), (v: string) => /^path \d{2,}$/.test(v));
  await click('sign-undo');
  check('Signature: undo', text('sign-out'), '0 strokes');
  await drag('sign-pad', [30, 60], [120, 120], { steps: 8 });
  await drag('sign-pad', [130, 120], [250, 50], { steps: 8 });
  await click('sign-png');
  check('Signature: PNG', await until(() => exists('sign-image'), 3000), true);
  await shot('signature', 400);

  // ---- Cropper
  await showDemo('cropper');
  await sleep(800);
  await click('crop-go');
  check('Cropper: fits (a circle over 600 × 400)', text('crop-rect'), '100,0 400×400');
  await click('crop-zoom-in', 150);
  check('Cropper: zoom', text('crop-rect'), '140,40 320×320');
  await drag('crop-area', [150, 130], [250, 130]);
  check('Cropper: moved', text('crop-rect'), (v: string) => /^\d+,40 320×320$/.test(v) && Number(v.split(',')[0]) < 140);
  await click('crop-go');
  check('Cropper: PNG', await until(() => exists('crop-image'), 3000), true);
  await shot('cropper', 400);
  await click('crop-shape-rect', 500);
  await sleep(800);
  await click('crop-go');
  check('Cropper: 16:9', text('crop-rect'), '0,31 600×338');
};

export const testInputsPickers = async () => {
  await openGroup('pickers');

  // ---- MonthPicker, QuarterPicker, YearPicker, MonthGrid
  await showDemo('month-year');
  check('MonthPicker', text('mp-text'), 'March 2026');
  await click('mp', 500);
  await until(() => exists('mp-grid-7'), 2000);
  await shot('month-picker', 300);
  await click('mp-grid-7', 500);
  check('MonthPicker: chosen', text('mp-text'), 'July 2026');
  await click('qp', 500);
  await until(() => exists('qp-grid-q3'), 2000);
  await click('qp-grid-q3', 500);
  check('QuarterPicker', text('qp-text'), `Q3 ${new Date().getFullYear()}`);
  await click('yp', 500);
  await until(() => exists('yp-grid-next'), 2000);
  await click('yp-grid-next', 100);
  await click('yp-grid-2031', 100);
  await click('yp-grid-2029', 500);
  check('YearPicker: max', text('yp-text'), '2029');
  await click('mg-3');
  check('MonthGrid: min', text('mg-value'), 'May 1, 2026');
  await click('mg-6');
  check('MonthGrid', text('mg-value'), 'Jun 1, 2026');

  // ---- Calendar marks
  await showDemo('calendar-marks');
  check('Calendar: badges', exists('cm-badge-10') && exists('cm-badge-18') && !exists('cm-badge-5'), true);
  await click('cm-26');
  await click('cm-1');
  check('Calendar: disabled days', text('cm-value'), 'Nov 12, 2026');
  await click('cm-3');
  check('Calendar: a marked day', text('cm-value'), 'Nov 3, 2026');
  await shot('calendar-marks', 300);
  await click('cm-busy', 200);
  check('Calendar: the marks follow their signals', exists('cm-badge-10'), false);
};

export const testInputsDisplay = async () => {
  await openGroup('display');

  // ---- Skeleton
  await showDemo('skeleton-more');
  check('SkeletonPreset: loading', exists('sk-avatar') && !exists('sk-done'), true);
  await shot('skeleton-shimmer', 300);
  await click('sk-loading', 200);
  check('SkeletonPreset: loaded', exists('sk-done') && !exists('sk-avatar'), true);

  // ---- Progress
  await showDemo('progress-more');
  check('Progress: text after', text('pm-after-text'), '45%');
  check('Progress: inside', text('pm-inside-text'), '45%');
  check('Progress: steps', text('pm-steps-text'), '2 / 5');
  check('ProgressRing: the value', text('pm-ring-text'), '45%');
  await click('pm-more', 400);
  check('Progress: changed', text('pm-after-text') === '55%' && text('pm-steps-text') === '3 / 5', true);
  await shot('progress-more', 300);
};
