import { act, check, click, exists, openGroup, shot, showDemo, sleep, text, type } from '../tester';

export const testTableMore = async () => {
  await openGroup('data');

  // ---- a frozen column
  await showDemo('table-frozen');
  const x = (id: string) => Math.round(Number(act(id, 'screenX')));
  const [name, city] = [x('frozen-sort-name'), x('frozen-sort-city')];
  await click('frozen-right', 700);
  check('DataTable: the others scroll sideways', x('frozen-sort-city') < city - 50);
  check('DataTable: the frozen column stays', Math.abs(x('frozen-sort-name') - name) <= 2);
  await click('frozen-check-1');
  check('DataTable: a frozen check box', exists('frozen-check-1'));
  await shot('table-frozen');
  await click('frozen-left', 600);

  // ---- rows that open
  await showDemo('table-expand');
  check('DataTable: opened at the start', exists('orders-detail-1043'));
  check('DataTable: closed at the start', exists('orders-detail-1041'), false);
  await click('orders-expand-1041', 400);
  check('DataTable: a row opened', exists('orders-detail-1041'));
  check('DataTable: one without a detail has no arrow', exists('orders-expand-1044'), false);
  await click('orders-row-1042');
  check('DataTable: onRowPress', text('orders-value'), '1042');
  await shot('table-expand');
  await click('orders-expand-1043', 400);
  check('DataTable: a row closed', exists('orders-detail-1043'), false);

  // ---- a tree
  await showDemo('table-tree');
  check('DataTable: tree, open at the start', exists('files-row-app') && exists('files-row-ui'));
  check('DataTable: tree, a closed folder', exists('files-row-button'), false);
  await click('files-toggle-ui', 200);
  check('DataTable: tree, opened', exists('files-row-button'));
  await click('files-sort-size', 200);
  await shot('table-tree');
  await click('files-sort-size');
  await click('files-sort-size');
  await type('files-search', 'guide');
  act('files-search', 'blur');
  await sleep(200);
  check('DataTable: tree, found with what is above it', exists('files-row-guide') && exists('files-row-docs'));
  check('DataTable: tree, the others hidden', exists('files-row-src'), false);
};
