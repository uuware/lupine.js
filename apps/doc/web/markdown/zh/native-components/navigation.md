---
title: 导航
---

# 导航

## 路由

`Pages` 是一组标签页，上面可以压一叠页面。在手机上，推入的页面从右边滑进来，可以从左边缘拖回去；在宽窗口里页面直接切换，没有动画。

```tsx
import { Text, View } from 'lupine.native.core';
import { col, NavBar, NavItem, OverlayHost, Pages, Route, router, Row, Screen, Section } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const items: NavItem[] = [
  { key: '/', label: '首页', icon: icons.home, testID: 'tab-home' },
  { key: '/inbox', label: '消息', icon: icons.bell, badge: () => 3, testID: 'tab-inbox' },
  { key: '/me', label: '我的', icon: icons.user, testID: 'tab-me' },
];

const Home = () => (
  <Screen title='首页' grouped>
    <Section>
      <Row label='第一条' onPress={() => router.push('/item/1', { from: 'home' })} />
    </Section>
  </Screen>
);
const Item = (p: { id: string; from?: string }) => (
  <Screen title={`#${p.id}`} onBack={router.back} padded>
    <Text>{p.from}</Text>
  </Screen>
);
const routes: Route[] = [
  { path: '/item/:id', page: (p) => <Item id={p.id} from={p.from} />, title: (p) => `第 ${p.id} 条` },
  { path: '/settings', page: () => <Screen title='设置' onBack={router.back} /> },
];

export const App = () => (
  <View style={{ flex: 1, backgroundColor: col('bg') }}>
    <Pages
      side={240}
      title='我的应用'
      tabs={[
        { path: '/', page: Home },
        { path: '/inbox', page: () => <Screen title='消息' />, title: '消息' },
        { path: '/me', page: () => <Screen title='我的' /> },
      ]}
      routes={routes}
      notFound={() => <Screen title='找不到页面' onBack={router.back} />}
    >
      <NavBar items={items} active={router.tab} onPress={router.navigate} width={240} />
    </Pages>
    <OverlayHost />
  </View>
);
```

| `Pages` 属性 | 说明 |
| --- | --- |
| `tabs` | `{ path, page, title? }[]`：标签页；第一次访问时创建，之后一直保留 |
| `routes` | `{ path, page(params), title?, swipe? }[]`：推到标签页上面的页面 |
| `notFound` | 没有路由匹配时显示的页面 |
| `children` | 显示在页面下方、会被推入的页面盖住：标签栏 |
| `side` | 宽窗口里，children 变成左侧这个宽度的一列，和页面并排 |
| `title` | 页面或标签页没有标题时用的标题 |

路由路径可以带参数（`'/item/:id'`）；`'*'` 匹配任何路径（放在最后；`params.path` 是路径）。推入路径的查询参数也会变成参数：`router.push('/item/1', { from: 'home' })` 打开 `/item/1?from=home`，页面收到 `{ id: '1', from: 'home' }`。某个路由设 `swipe: false` 可以关闭从边缘拖回。

当前显示的页面的 `title`（没有就用 `Pages` 的）通过 `setTitle` 设置：浏览器标签页、服务器渲染的页面，以及 macOS 和 Windows 的窗口标题。没有 `title` 的页面可以自己调用 `setTitle`。

| `router.` | 说明 |
| --- | --- |
| `push(path, params?)` | 在当前页面上打开一个页面；如果是标签页的路径，就切换到那个标签页 |
| `replace(path, params?)` | 替换最上面的页面 |
| `back()` | 关闭最上面的页面；没有页面时返回 `false` |
| `navigate(path)` | 切换到某个标签页并关闭所有页面 |
| `path()` `tab()` | 当前显示的路径和当前标签页（signal） |
| `canGoBack()` | 是否有可以返回的页面 |
| `followUrl(options?)` | 让浏览器地址栏跟随应用，见下文 |

Android 的返回键会调用 `router.back()`；没有页面可关时，由应用自己的 `onBack` 处理（见[导航](../native/navigation)）。返回时推入的页面会被移除，它的 `onCleanup` 会运行。

```tsx
import { createEffect, setTitle } from 'lupine.native.core';
import { Screen, useShown } from 'lupine.native.components';

export const Inbox = () => {
  const shown = useShown(); // 在页面创建时调用
  createEffect(() => shown() && setTitle('消息'));
  return <Screen title='消息' />;
};
```

`useShown()` 表示这个页面（或标签页）是否正显示在屏幕上；标签页会被保留，所以每次回到它时上面的代码都会再次运行。`useFocused()` 作用相同，但只用于推入的页面。`openLink(href)` 在路由里打开路径，或在外部打开地址，和 `Row`、`T`、`Button` 的 `href` 一样；`webHref(href)` 只在网页上传出 `href`，供自己的组件生成 `<a href>`。

## 网页上的地址

在网页上，`router.followUrl()` 把路由和地址栏连起来：地址栏显示页面的路径（`/item/1`），浏览器的后退、前进按钮在应用里移动，打开某个地址就显示它的页面。调用一次即可，它返回一个停止的函数。

```tsx
import { router } from 'lupine.native.components';

router.followUrl(); // lupine.api 网站的页面：服务器对每个路径都返回这个页面
router.followUrl({ paths: true, base: '/my-project' }); // 静态页面，例如 GitHub Pages 上的 /my-project
```

在其他平台上它什么也不做。在没有服务器、服务器也不认识这些路径的静态页面上，需要 `paths: true`；`base` 是页面在网站上所在的文件夹（应用里的路径不带它），404 页面带来的 `?redirect=` 也会被打开。在 lupine.web 保留的页面里（`pageRouter.use('*', AppPage, { keep: true })`），它也会跟随网站上指向应用的链接。模板的完整写法见[概览](overview)。

## 标签栏和侧边栏

`NavBar` 是适用于各种宽度的标签菜单：手机上是底部标签栏，宽窗口里是左侧带名称的一列。像上面那样把它放进 `Pages side={width}`，`width` 相同（默认 240）。

| `NavItem` | 说明 |
| --- | --- |
| `key` | 标签页的路径 |
| `label` `icon` | 名称和图标 |
| `badge` | 返回数字的函数；0 时不显示 |
| `raised` | 突出于标签栏的圆形按钮（新建、扫码） |
| `testID` | 必填：测试用的名字 |

`NavBar` 的属性：`items`、`active`（通常是 `router.tab`）、`onPress`（通常是 `router.navigate`）、`header`（宽窗口里显示在菜单项上方）、`width`。`BottomTabBar` 和 `Sidebar` 是它的两半，属性相同，供自定义布局使用。

<table><tr>
<td><img src="/lupine.js/assets/doc/templates/fullstack-note-ios-1-home.png" width="220" alt="手机上带凸起按钮的标签栏"></td>
<td><img src="/lupine.js/assets/doc/templates/fullstack-note-macos-1-home.png" width="480" alt="宽窗口里作为侧边栏的 NavBar"></td>
</tr></table>

## 页面里的标签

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
          { key: 'new', title: '最新', icon: icons.clock, content: () => <T>...</T> },
          { key: 'best', title: '最热', badge: () => 3, content: () => <T>...</T> },
        ]}
      />
      <SlideTabs
        style={{ flex: 1 }}
        tabs={[
          { key: 'a', title: '滑动', content: () => <T>A</T> },
          { key: 'b', title: '我', content: () => <T>B</T> },
        ]}
      />
    </>
  );
};
```

`Tabs`：一排标签（`key`、`title`、`icon`、`badge`），下面是它们的 `content`；`active` 和 `onChange` 可选（不给时它自己记住）。`SlideTabs` 的页面可以左右滑动；它需要有限的高度，比如 `flex: 1`。标签的内容在第一次显示时创建，之后保留。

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
      onAdd={() => (setTabs([...tabs(), { key: String(next), title: `新文件 ${next}` }]), setActive(String(next++)))}
      content={(tab) => <T>{tab.title}</T>}
      style={{ flex: 1 }}
    />
  );
};
```

`EditableTabs` 是编辑器那样的标签：双击改名，拖动换位置（手机上要先长按），× 关闭。列表由你持有：`onChange(tabs, active)` 收到新的列表。另有 `onClose(key)`、`rename={false}`、`right`，每个标签还可以有 `icon`、`dirty`（一个小圆点）和 `closable`。

<img src="/lupine.js/assets/doc/demo/tabs.png" width="280" alt="Tabs"> <img src="/lupine.js/assets/doc/demo/slide.png" width="280" alt="SlideTabs"> <img src="/lupine.js/assets/doc/demo/editable.png" width="280" alt="EditableTabs">

## 菜单

```tsx
import { createSignal, View } from 'lupine.native.core';
import { Breadcrumb, MenuBar, MenuItem, NavTree, onShortcut } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const open = () => console.log('open');
const items: MenuItem[] = [
  {
    key: 'file',
    label: '文件',
    items: [
      { key: 'open', label: '打开', icon: icons.folder, shortcut: 'mod+o', onPress: open },
      { key: 'line', label: '', divider: true },
      { key: 'quit', label: '退出' },
    ],
  },
  { key: 'help', label: '帮助', icon: icons.help },
];

export const Desktop = () => {
  const [active, setActive] = createSignal<string | null>('open');
  onShortcut({ 'mod+o': open });
  return (
    <View>
      <MenuBar items={items} onSelect={(item) => console.log(item.key)} />
      <NavTree items={items} active={active} onSelect={(item) => setActive(item.key)} open='all' />
      <Breadcrumb items={[{ label: '首页' }, { label: '文章' }, { label: '你好' }]} onSelect={(index) => console.log(index)} max={4} />
    </View>
  );
};
```

| 名称 | 说明 |
| --- | --- |
| `MenuItem` | `key`、`label`、`icon`、`onPress`、`items`（子菜单或分组）、`disabled`、`hidden`、`divider`、`badge`、`shortcut` |
| `MenuBar` | 桌面的菜单栏；方向键、回车和 Esc 都能用。窄窗口里变成一个菜单按钮，用树形打开同样的菜单项（`collapse='never'` 保持菜单栏）。属性：`items`、`onSelect`、`active`、`left`、`right` |
| `NavTree` | 多级菜单；分组可以展开和收起，`active` 项所在的分组是展开的。属性：`items`、`active`、`onSelect`、`open`（键的列表或 `'all'`）、`accordion`（一次只展开一组）、`indent` |
| `Breadcrumb` | `items`（`label`、`icon`、`onPress`）、`onSelect(index)`、`separator`（`'chevron'` 或 `'slash'`）、`max`、`narrowMax`（3）：中间部分变成“…” |

### 快捷键

`onShortcut({ 'mod+s': save, escape: close })` 在组件存在期间有效；`mod` 在苹果系统上是 ⌘，其他系统上是 Ctrl。`onKey(fn)` 收到实体键盘的每个按键（`key`、`ctrl`、`meta`、`alt`、`shift`），不包括输入框里打的字。`shortcutText('mod+shift+s')` 是菜单里的写法（⇧⌘S 或 Ctrl+Shift+S），`matchShortcut(shortcut, key)` 用来判断是否匹配。

## 步骤

```tsx
import { createSignal } from 'lupine.native.core';
import { Steps, T, TextField, Wizard } from 'lupine.native.components';

export const Order = () => {
  const [step, setStep] = createSignal(1); // 从 0 开始
  const [name, setName] = createSignal('');
  return (
    <>
      <Steps titles={['地址', '支付', '完成']} step={step} onPress={setStep} />
      <Wizard
        steps={[
          { title: '姓名', content: () => <TextField label='姓名' value={name} onChangeText={setName} />, valid: () => !!name() },
          { title: '确认', content: () => <T>{name}</T> },
        ]}
        onDone={() => console.log('done')}
      />
    </>
  );
};
```

`Steps` 显示进行到哪一步（`titles`、`step` 从 0 开始、`error`）；已完成的步骤可以点击（`onPress`）。`Wizard` 再加上当前步骤的内容和“上一步”“下一步”按钮；“下一步”要等 `valid` 为真，最后一步的按钮是 `doneText`（默认“完成”），点击调用 `onDone`。

## 底层部件

`createSwipeBack({ back })` 是 `Pages` 用的从左边缘拖回，供自己的页面栈使用：它返回 `x()`（拖动的距离，没有手指时为 `null`）和一个 `Edge` 组件。`latch(fn)` 是一个 memo，`fn` 一旦为真就一直为真（用于第一次访问时才创建内容）。
