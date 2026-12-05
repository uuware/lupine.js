---
title: Lupine.web.components

sidebar:
  - text: 编辑器与预览
    items:
      - /zh/lupine.web.components/editors
      - /zh/lupine.web.components/media
---

# lupine.web.components

只有网页才有的东西：编辑器（富文本、图片、PDF）和 PDF 预览。所有平台（包括 web）通用的组件在 [lupine.native.components](../native-components/overview)：lupine.web 的页面可以直接显示它们（[网页里也能显示](../native/web-target)），两边是同一个渲染器。

- 在线演示：[/demo](/demo)，所有组件（这个包的在“Web pages only”分组里）。自己的管理页面也一样：`import { DemoPage } from 'lupine.web.components/demo'`，然后 `pageRouter.use('/admin/demo', DemoPage)`（只有引用它的页面才会把示例打进包里；分组本身是 `webExamples`，可以交给 lupine.native.components 的 `ExampleBrowser`）。
- 颜色来自 [主题](../essentials/theme) 的变量，明暗主题自动适应。
- 页面里的按钮和输入框也可以直接用类名：`button-base`、`button-s`、`input-base`、`input-s`。

## 其他组件去了哪里

以前的版本这里有很多组件，现在每个都有所有平台通用的对应物：

| 以前 | 现在 |
| --- | --- |
| `NotificationMessage.sendMessage(text, NotificationColor.Error)` | `Toast.error(text)`（`success warning info`） |
| `ActionSheetSelectPromise({ title, options })`、`ActionSheetSelect.show(...)` | `await ActionSheet.select({ title, options })`：返回下标，取消是 `-1`（[浮层](../native-components/overlays)） |
| `ActionSheetInputPromise`、`ActionSheetMessage`、`InputWithTitle` | `await MessageBox.prompt({ title, value })`：返回文字，取消是 `null` |
| `WebActionSheet`、`ModalWindow`、`WebMessageBox` | `MessageBox.confirm / alert`、`openSheet`、`Dialog`、`BottomSheet` |
| `FloatWindow` | `openWindow`、`FloatingWindow` |
| `ActionSheetColorPicker`、`ActionSheetThemePicker`、`ThemeSelector` | `pickColor()`、`pickTheme()` |
| `WebButton`、`ToggleButton`、`TogglePlayButton`、`ToggleSwitch` | `Button`（开关用 `selected`）、`IconButton`、`Switch`（[按钮](../native-components/basics)） |
| `LoadingSpin`、`Spinner01–03`、`WebProgress` | `Loading`、`Spinner`、`Progress`、`ProgressRing`、`showProgress()`（上传时的进度框） |
| `WebPopupMenu`、`PopupMenuWithButton`、`PopupMenuWithLabel` | `PopupMenu` |
| `WebMenuBar`、`MenuSidebar`、`WebTabs`、`MobileHeader…`、`MobileFooterMenu`、`MobileSideMenu` | `MenuBar`、`Sidebar`、`NavTree`、`Tabs`、`Header`、`BottomTabBar`、`SideMenu`（[导航](../native-components/navigation)） |
| `SliderFrame`、`ResponsiveFrame`、`HeaderWithBackFrame` | `Pages`（页面栈）、`SlidePanel`、`Screen` + `Header` |
| `PagingLink`、`getDefaultPageLimit` | `Paging`（`sizes`：每页条数）、`DataTable`（[数据](../native-components/data)） |
| `SelectWithTitle`、`WebEditableLabel`、`WebSearchInput`、`Range`、`StarsComponent`、`SelectAngleComponent` | `Select`、`EditableLabel`、`SearchInput`、`Slider`、`Stars`、带 `onChange` 的 `Gauge`（[表单](../native-components/forms)） |
| `WebCard`、`Panel`、`WebCarousel` | `Card`、`Section`、`Carousel` |
| `Web…Chart`、`GaugeChart` | [图表](../native-components/charts) |
| `demoPageRouter`、`DemoStory` | `lupine.web.components/demo` 的 `DemoPage` 和 `webExamples`（lupine.native.components 的示例浏览器） |
| `ClockIcon`、`CopyIcon` …（svg-props）、`SvgIconNames`、`loadSvgIconStyles` | `lupine.core/icons` 的图标，配合 lupine.web 的 `Icon`；手写 HTML 的地方用 `iconHtml(icons.bold)` |
| `YouTubePlayer`、`MapWrapper` | `YouTubePlayer`、`MapView`（[媒体](../native-components/media)） |
| `DragFresh` | `ScrollView` / `Screen` 的 `onRefresh` |
| `WebTextGlow`、`WebTextScale`、`WebTextWave` | `TextGlow`、`TextScale`、`TextWave`（[动画](../native-components/motion)） |
| `createField` | `lupine.web`（[表单](../essentials/forms)） |
| `uploadFile`、`downloadFile`、`blobToBase64` … | `lupine.core`（[uploadFile](../lupine.web.components-libs/upload-file)） |
| `PageTitle`、`MetaDescription`、`MetaData` | `setTitle`、`setMeta`（服务器、浏览器、桌面应用的窗口都适用） |
| `Icon`、`Redirect`、主题（`baseThemes`、`lightThemes`、`darkThemes`、`webThemeVars`、`deriveWebTheme`） | `lupine.web`（[图标](../essentials/icons)、[主题](../essentials/theme)） |
| `WebSvg` | `sanitizeSvgContent`（[图标](../essentials/icons)） |
| `HtmlLoad` | async 页面，或者 signal |
| `downloadStream`、`downloadLink` | `<a download>`（Blob 用 `URL.createObjectURL`） |
| `isSafeAreaSupported`、`backActionHelper`、`DomUtils`、`stopPropagation` | CSS 的 `env(safe-area-inset-top)`、`onBack`、`document.querySelector`、`e.stopPropagation()` |

lupine.api 的 admin 页面里，`lupine.api/admin` 的 `adminUi` 有 admin 风格的小工具：`confirmSheet`、`promptSheet`、`openDialog`、`buttonDialog`、`Pager`、`SearchBox`、`SelectBox`、`ActionMenu`、`Meter`。
