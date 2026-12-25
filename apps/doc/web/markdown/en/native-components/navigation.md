---
title: Navigation
---

# Navigation

## The router

`Pages` is a set of tabs with a stack of pages over them. On phones a pushed page slides in from the right and can be dragged back from the left edge; on wide windows pages change without animation.

```tsx
import { Text, View } from 'lupine.native.core';
import { col, NavBar, NavItem, OverlayHost, Pages, Route, router, Row, Screen, Section } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const items: NavItem[] = [
  { key: '/', label: 'Home', icon: icons.home, testID: 'tab-home' },
  { key: '/inbox', label: 'Inbox', icon: icons.bell, badge: () => 3, testID: 'tab-inbox' },
  { key: '/me', label: 'Me', icon: icons.user, testID: 'tab-me' },
];

const Home = () => (
  <Screen title='Home' grouped>
    <Section>
      <Row label='First item' onPress={() => router.push('/item/1', { from: 'home' })} />
    </Section>
  </Screen>
);
const Item = (p: { id: string; from?: string }) => (
  <Screen title={`#${p.id}`} onBack={router.back} padded>
    <Text>{p.from}</Text>
  </Screen>
);
const routes: Route[] = [
  { path: '/item/:id', page: (p) => <Item id={p.id} from={p.from} />, title: (p) => `Item ${p.id}` },
  { path: '/settings', page: () => <Screen title='Settings' onBack={router.back} /> },
];

export const App = () => (
  <View style={{ flex: 1, backgroundColor: col('bg') }}>
    <Pages
      side={240}
      title='My app'
      tabs={[
        { path: '/', page: Home },
        { path: '/inbox', page: () => <Screen title='Inbox' />, title: 'Inbox' },
        { path: '/me', page: () => <Screen title='Me' /> },
      ]}
      routes={routes}
      notFound={() => <Screen title='Not found' onBack={router.back} />}
    >
      <NavBar items={items} active={router.tab} onPress={router.navigate} width={240} />
    </Pages>
    <OverlayHost />
  </View>
);
```

| `Pages` prop | Meaning |
| --- | --- |
| `tabs` | `{ path, page, title? }[]`: the tabs; a tab is created on its first visit and kept |
| `routes` | `{ path, page(params), title?, swipe? }[]`: pages that are pushed over the tabs |
| `notFound` | the page for a path that no route has |
| `children` | below the pages, covered by pushed pages: the tab bar |
| `side` | on wide windows the children are a column of this width on the left, beside the pages |
| `title` | the title when the page or tab has none |

A route path has parameters (`'/item/:id'`); `'*'` takes any path (put it last; `params.path` is the path). A page under a pushed one keeps its state, but is not drawn while it is covered (phones and desktops). The query of a pushed path becomes parameters too: `router.push('/item/1', { from: 'home' })` opens `/item/1?from=home`, and the page gets `{ id: '1', from: 'home' }`. `swipe: false` turns off the drag back from the edge for a route.

The `title` of the page shown (else of `Pages`) is set with `setTitle`: the tab of the browser, the page that the server renders, and the window on macOS and Windows. A page without `title` can call `setTitle` itself.

| `router.` | Meaning |
| --- | --- |
| `push(path, params?)` | opens a page over the current one; a path of a tab switches to that tab |
| `replace(path, params?)` | instead of the page on top |
| `back()` | closes the page on top; `false` if there is none |
| `navigate(path)` | switches to a tab and closes all pages |
| `path()` `tab()` | the path shown and the current tab (signals) |
| `canGoBack()` | is there a page to go back from |
| `followUrl(options?)` | the address bar of the browser follows the app, see below |

The back button of Android calls `router.back()`; when there is no page left, the app's own `onBack` handlers decide ([Navigation](../native/navigation)). A pushed page is removed when you go back, and its `onCleanup` runs.

```tsx
import { createEffect, setTitle } from 'lupine.native.core';
import { Screen, useShown } from 'lupine.native.components';

export const Inbox = () => {
  const shown = useShown(); // call it while the page is created
  createEffect(() => shown() && setTitle('Inbox'));
  return <Screen title='Inbox' />;
};
```

`useShown()` tells whether this page (or tab) is the one on screen; tabs are kept, so this runs again each time you come back. `useFocused()` is the same for a pushed page only. `openLink(href)` opens a path in the router or an address outside, as `href` of `Row`, `T` and `Button` does; `webHref(href)` passes `href` on only on the web, for `<a href>` in components of your own.

## Addresses on the web

On the web, `router.followUrl()` connects the router to the address bar: it shows the path of the page (`/item/1`), the back and forward buttons of the browser move in the app, and an address that is opened shows its page. Call it once; it returns a function that stops it.

```tsx
import { router } from 'lupine.native.components';

router.followUrl(); // the page of a site of lupine.api: the server gives the page for every path
router.followUrl({ paths: true, base: '/my-project' }); // a static page, e.g. on GitHub Pages under /my-project
```

It does nothing on the other platforms. On a static page without a server that knows the paths it needs `paths: true`; `base` is the folder of the page on its site (the app's paths stay without it), and a `?redirect=` of a 404 page is opened. In a page that lupine.web keeps (`pageRouter.use('*', AppPage, { keep: true })`) it also follows the links of the site to the app. See [Overview](overview) for the whole setup of the templates.

## Tab bar and side bar

`NavBar` is the menu of the tabs for every width: a tab bar at the bottom on phones, a column with names on the left on wide windows. Put it into `Pages side={width}` with the same `width` (default 240), as above.

| `NavItem` | Meaning |
| --- | --- |
| `key` | the path of the tab |
| `label` `icon` | its name and icon |
| `badge` | a function with a number; 0 shows nothing |
| `raised` | a round button that stands out of the tab bar (Create, Scan) |
| `testID` | required: the name for tests |

`NavBar` props: `items`, `active` (usually `router.tab`), `onPress` (usually `router.navigate`), `header` (above the items on wide windows), `width`. `BottomTabBar` and `Sidebar` are the two halves with the same props, for layouts of your own.

<table><tr>
<td><img src="/lupine.js/assets/doc/templates/fullstack-note-ios-1-home.png" width="220" alt="NavBar as a tab bar with a raised button on a phone"></td>
<td><img src="/lupine.js/assets/doc/templates/fullstack-note-macos-1-home.png" width="480" alt="NavBar as a side column on a wide window"></td>
</tr></table>

## Tabs in a page

```tsx
import { createSignal } from 'lupine.native.core';
import { SlideTabs, T, Tabs } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const News = () => {
  const [active, setActive] = createSignal('new');
  return (
    <>
      <Tabs
        active={active}
        onChange={setActive}
        tabs={[
          { key: 'new', title: 'Latest', icon: icons.clock, content: () => <T>...</T> },
          { key: 'best', title: 'Best', badge: () => 3, content: () => <T>...</T> },
        ]}
      />
      <SlideTabs
        style={{ flex: 1 }}
        tabs={[
          { key: 'a', title: 'Swipe', content: () => <T>A</T> },
          { key: 'b', title: 'Me', content: () => <T>B</T> },
        ]}
      />
    </>
  );
};
```

`Tabs`: a strip of tabs (`key`, `title`, `icon`, `badge`) with their `content` below; `active` and `onChange` are optional (without them it keeps its own). `SlideTabs` are tabs whose pages are swiped; they need a bounded height, such as `flex: 1`. The content of a tab is created when it is first shown, and kept.

```tsx
import { createSignal } from 'lupine.native.core';
import { EditableTab, EditableTabs, T } from 'lupine.native.components';

export const Editor = () => {
  const [tabs, setTabs] = createSignal<EditableTab[]>([{ key: '1', title: 'notes.md' }, { key: '2', title: 'todo.md', dirty: true }]);
  const [active, setActive] = createSignal<string | null>('1');
  let next = 3;
  return (
    <EditableTabs
      tabs={tabs}
      active={active}
      onChange={(list, key) => (setTabs(list), setActive(key))}
      onAdd={() => (setTabs([...tabs(), { key: String(next), title: `new ${next}` }]), setActive(String(next++)))}
      content={(tab) => <T>{tab.title}</T>}
      style={{ flex: 1 }}
    />
  );
};
```

`EditableTabs` are tabs as in an editor: a double tap renames, a drag moves (on phones after a long press), × closes. The list belongs to you: `onChange(tabs, active)` gets the new one. Also `onClose(key)`, `rename={false}`, `right`, and per tab `icon`, `dirty` (a dot) and `closable`.

<img src="/lupine.js/assets/doc/demo/tabs.png" width="280" alt="Tabs"> <img src="/lupine.js/assets/doc/demo/slide.png" width="280" alt="SlideTabs"> <img src="/lupine.js/assets/doc/demo/editable.png" width="280" alt="EditableTabs">

## Menus

```tsx
import { createSignal, View } from 'lupine.native.core';
import { Breadcrumb, MenuBar, MenuItem, NavTree, onShortcut } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const open = () => console.log('open');
const items: MenuItem[] = [
  {
    key: 'file',
    label: 'File',
    items: [
      { key: 'open', label: 'Open', icon: icons.folder, shortcut: 'mod+o', onPress: open },
      { key: 'line', label: '', divider: true },
      { key: 'quit', label: 'Quit' },
    ],
  },
  { key: 'help', label: 'Help', icon: icons.circleHelp },
];

export const Desktop = () => {
  const [active, setActive] = createSignal<string | null>('open');
  onShortcut({ 'mod+o': open });
  return (
    <View>
      <MenuBar items={items} onSelect={(item) => console.log(item.key)} />
      <NavTree items={items} active={active} onSelect={(item) => setActive(item.key)} open='all' />
      <Breadcrumb items={[{ label: 'Home' }, { label: 'Posts' }, { label: 'Hello' }]} onSelect={(index) => console.log(index)} max={4} />
    </View>
  );
};
```

| Name | Meaning |
| --- | --- |
| `MenuItem` | `key`, `label`, `icon`, `onPress`, `items` (a submenu or group), `disabled`, `hidden`, `divider`, `badge`, `shortcut` |
| `MenuBar` | a menu bar for desktops; arrows, Enter and Escape work. On narrow windows a menu button opens the same items as a tree (`collapse='never'` keeps the bar). Props: `items`, `onSelect`, `active`, `left`, `right` |
| `NavTree` | a menu of several levels; groups open and close, the groups of the `active` item are open. Props: `items`, `active`, `onSelect`, `open` (keys, or `'all'`), `accordion` (one group open), `indent` |
| `Breadcrumb` | `items` (`label`, `icon`, `onPress`), `onSelect(index)`, `separator` (`'chevron'` or `'slash'`), `max`, `narrowMax` (3): the middle becomes "…" |

### Keyboard shortcuts

`onShortcut({ 'mod+s': save, escape: close })` runs while the component lives; `mod` is ⌘ on Apple systems and Ctrl elsewhere. `onKey(fn)` gets every key of a hardware keyboard (`key`, `ctrl`, `meta`, `alt`, `shift`, `field`), not the text typed into a field: of the keys pressed in a field only Escape comes, and with `onKey(fn, { fields: true })` also ArrowUp, ArrowDown, Enter, Tab, PageUp and PageDown, with `field` true. On desktops and in pages Escape is also back (`onBack` closes a dialog or a sheet); a handler that has done something with Escape calls `escapeUsed()` (from lupine.native.core), so that the same key doesn't also go back. `onShortcut` and `Hotkeys` do that for you. `shortcutText('mod+shift+s')` is how a menu shows it (⇧⌘S or Ctrl+Shift+S), `matchShortcut(shortcut, key)` tests one. Shortcuts with titles for a help sheet, and layers for dialogs: [`Hotkeys`](#hotkeys-and-a-command-palette).

## Steps

```tsx
import { createSignal } from 'lupine.native.core';
import { Steps, T, TextField, Wizard } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Order = () => {
  const [step, setStep] = createSignal(1); // from 0
  const [name, setName] = createSignal('');
  return (
    <>
      <Steps titles={['Address', 'Payment', 'Done']} step={step} onPress={setStep} />
      <Steps
        vertical
        items={[
          { title: 'Order placed', description: 'Monday 10:24', status: 'done' },
          { title: 'Payment refused', description: 'The card was declined.', status: 'error' },
          { title: 'Shipped', description: 'Within 2 days', status: 'wait', icon: icons.send },
        ]}
      />
      <Wizard
        vertical
        steps={[
          { title: 'Name', description: 'As on your card', content: () => <TextField label='Name' value={name} onChangeText={setName} />, valid: () => !!name() },
          { title: 'Check', content: () => <T>{name}</T> },
        ]}
        onDone={() => console.log('done')}
      />
    </>
  );
};
```

`Steps` shows where you are: `titles`, or `items` (`title`, `description`, `status`, `icon` instead of the number, and `content` under the description when vertical); `step` from 0, `error` (the current step failed), `vertical`. Without its own `status` (`'done'`, `'current'`, `'error'`, `'wait'`) a step is done before `step`, current at it and waiting after it. Done steps can be pressed (`onPress`).

`Wizard` adds the content of the current step and Back / Next buttons; Next waits for `valid`, the last one is `doneText` (default "Finish") and calls `onDone`. Steps may have a `description`. With `vertical` the content and the buttons are under the title of the current step.

## Toolbars and filters

```tsx
import { createSignal } from 'lupine.native.core';
import { DropdownMenu, Toolbar } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Editor = () => {
  const [bold, setBold] = createSignal(false);
  const [kind, setKind] = createSignal('all');
  const [sort, setSort] = createSignal('new');
  return (
    <>
      <Toolbar
        items={[
          { key: 'bold', icon: icons.bold, label: 'Bold', selected: bold, onPress: () => setBold(!bold()) },
          { key: 'link', icon: icons.link, label: 'Link', onPress: () => {} },
          { key: 'image', icon: icons.image, label: 'Picture', onPress: () => {} },
          { key: 'code', icon: icons.code, label: 'Code', disabled: true },
          { key: 'clear', icon: icons.removeFormatting, label: 'Clear formatting', destructive: true, onPress: () => {} },
        ]}
      />
      <DropdownMenu
        items={[
          { key: 'kind', options: [{ label: 'All', value: 'all' }, { label: 'Books', value: 'books', icon: icons.book }], value: kind, onChange: setKind },
          { key: 'sort', options: [{ label: 'Newest', value: 'new' }, { label: 'Price', value: 'price' }], value: sort, onChange: setSort },
        ]}
      />
    </>
  );
};
```

| Name | Props |
| --- | --- |
| `Toolbar` | a row of icon buttons; what doesn't fit goes into a menu behind "…" at the end: `items` (`key`, `icon`, `label` (in that menu, and for screen readers), `onPress`, `disabled`, `selected`, `destructive`), `iconSize` (20), `gap` (4), `align` (`'start'`, `'center'`, `'end'`), `menuWidth`, `style` |
| `DropdownMenu` | filters in a bar at the top of a list: a press drops the options of one below the bar, over the list. `items` (`key`, `options`, `value`, `onChange`, `title` (shown when no option has the value), `disabled`), `activeColor`, `maxHeight` (of the panel, default 60% of the window), `style` |

## Hotkeys and a command palette

```tsx
import { Button, Command, CommandPalette, Hotkeys, KeyCaps, openCommandPalette, setThemePref, themePref } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const commands: Command[] = [
  { id: 'new', group: 'File', title: 'New file', icon: icons.filePlus, shortcut: 'mod+n', run: () => console.log('new') },
  { id: 'save', group: 'File', title: 'Save', icon: icons.save, shortcut: 'mod+s', run: () => console.log('save') },
  { id: 'theme', group: 'View', title: 'Toggle dark theme', icon: icons.moon, keywords: 'dark light mode', run: () => setThemePref(themePref() === 'dark' ? 'light' : 'dark') },
  { id: 'keys', group: 'Help', title: 'Keyboard shortcuts', icon: icons.keyboard, run: Hotkeys.showHelp },
];

export const Desktop = () => {
  Hotkeys.add({
    'mod+s': { run: () => console.log('save'), title: 'Save' },
    'shift+?': { run: Hotkeys.showHelp, title: 'Keyboard shortcuts' },
  });
  return (
    <>
      <CommandPalette commands={commands} />
      <Button title='Commands' icon={icons.command} onPress={async () => console.log(await openCommandPalette(commands))} />
      <KeyCaps keys='mod+k' />
    </>
  );
};
```

`Hotkeys.add(map, { modal? })` adds keyboard shortcuts of desktops and the web while the component lives, and returns the function that removes them. A value is a function, or `{ run, title?, group?, when?, fields? }`: `title` puts it into the list of `Hotkeys.showHelp()` (a sheet), `when` turns it on and off, `fields` lets it work in a text field too, for ArrowUp, ArrowDown, Enter, Tab, PageUp and PageDown (keys typed into a field are otherwise the field's, except with Ctrl or ⌘; Escape always comes). A `run` that returns `false` passes the key on. `mod` is ⌘ on a Mac and Ctrl elsewhere; `'shift+?'` also matches a `?` typed without shift. With `modal`, the hotkeys added before get no keys while these exist (a dialog). `Hotkeys.list()` and `Hotkeys.text(keys)` (⇧⌘S or Ctrl+Shift+S) are for lists of your own; `KeyCaps` shows a shortcut as keys.

`openCommandPalette(commands, { placeholder? })` opens a field with the commands that fit what is typed (every word has to be found in the `title`, `keywords` or `group`), the best first, kept together by group; Enter runs one. It answers with the `id` of the command that was run, or `null`. A `Command` has `id`, `title`, `icon`, `shortcut` (shown on the right; it isn't registered, see `Hotkeys`), `group`, `keywords`, `disabled`, `run`. `CommandPalette` renders nothing and opens it with `hotkey` (default `'mod+k'`); `onRun(id)` gets what was run.

The arrow keys (and Ctrl+N, Ctrl+P) move through the list while the search field has the focus; Escape closes it.

<img src="/lupine.js/assets/doc/demo/command-palette.png" width="320" alt="openCommandPalette">

## Lower level

`createSwipeBack({ back })` is the drag from the left edge that `Pages` uses, for stacks of your own: it returns `x()` (the drag, `null` without a finger) and an `Edge` component. `latch(fn)` is a memo that stays `true` once `fn` was true (content created on first visit).
