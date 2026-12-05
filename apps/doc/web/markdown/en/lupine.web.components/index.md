---
title: Lupine.web.components

sidebar:
  - text: Editors and viewers
    items:
      - /en/lupine.web.components/editors
      - /en/lupine.web.components/media
---

# lupine.web.components

What only a web page has: the editors (rich text, pictures, PDF) and a PDF viewer. The components for all platforms, the web included, are in [lupine.native.components](../native-components/overview): a page of lupine.web shows them as they are ([a web page can show them](../native/web-target)), one renderer for both.

- Live demo: [/demo](/demo), all the components (those of this package are in the group "Web pages only"). The same in your admin pages: `pageRouter.use('/admin/demo', DemoPage)` with `import { DemoPage } from 'lupine.web.components/demo'` (only a page that imports it has the examples in its bundle; `webExamples` is the group, for `ExampleBrowser` of lupine.native.components).
- Colors are variables of the [theme](../essentials/theme), for light and dark.
- Buttons and inputs of a page can also be had by class names: `button-base`, `button-s`, `input-base`, `input-s`.

## Where the other components went

Earlier versions had many components here. Each now has a counterpart for all platforms:

| Earlier | Now |
| --- | --- |
| `NotificationMessage.sendMessage(text, NotificationColor.Error)` | `Toast.error(text)` (`success warning info`) |
| `ActionSheetSelectPromise({ title, options })`, `ActionSheetSelect.show(...)` | `await ActionSheet.select({ title, options })`: the index, `-1` if cancelled ([Overlays](../native-components/overlays)) |
| `ActionSheetInputPromise`, `ActionSheetMessage`, `InputWithTitle` | `await MessageBox.prompt({ title, value })`: the text, `null` if cancelled |
| `WebActionSheet`, `ModalWindow`, `WebMessageBox` | `MessageBox.confirm / alert`, `openSheet`, `Dialog`, `BottomSheet` |
| `FloatWindow` | `openWindow`, `FloatingWindow` |
| `ActionSheetColorPicker`, `ActionSheetThemePicker`, `ThemeSelector` | `pickColor()`, `pickTheme()` |
| `WebButton`, `ToggleButton`, `TogglePlayButton`, `ToggleSwitch` | `Button` (`selected` for a toggle), `IconButton`, `Switch` ([Buttons](../native-components/basics)) |
| `LoadingSpin`, `Spinner01–03`, `WebProgress` | `Loading`, `Spinner`, `Progress`, `ProgressRing`, `showProgress()` (a box while uploading) |
| `WebPopupMenu`, `PopupMenuWithButton`, `PopupMenuWithLabel` | `PopupMenu` |
| `WebMenuBar`, `MenuSidebar`, `WebTabs`, `MobileHeader…`, `MobileFooterMenu`, `MobileSideMenu` | `MenuBar`, `Sidebar`, `NavTree`, `Tabs`, `Header`, `BottomTabBar`, `SideMenu` ([Navigation](../native-components/navigation)) |
| `SliderFrame`, `ResponsiveFrame`, `HeaderWithBackFrame` | `Pages` (a stack of pages), `SlidePanel`, `Screen` + `Header` |
| `PagingLink`, `getDefaultPageLimit` | `Paging` (`sizes`: how many on a page), `DataTable` ([Data](../native-components/data)) |
| `SelectWithTitle`, `WebEditableLabel`, `WebSearchInput`, `Range`, `StarsComponent`, `SelectAngleComponent` | `Select`, `EditableLabel`, `SearchInput`, `Slider`, `Stars`, `Gauge` with `onChange` ([Forms](../native-components/forms)) |
| `WebCard`, `Panel`, `WebCarousel` | `Card`, `Section`, `Carousel` |
| `Web…Chart`, `GaugeChart` | [charts](../native-components/charts) |
| `demoPageRouter`, `DemoStory` | `DemoPage` and `webExamples` of `lupine.web.components/demo` (the example browser of lupine.native.components) |
| `ClockIcon`, `CopyIcon` … (svg-props), `SvgIconNames`, `loadSvgIconStyles` | the icons of `lupine.core/icons` with `Icon` of lupine.web; `iconHtml(icons.bold)` where HTML is made by hand |
| `YouTubePlayer`, `MapWrapper` | `YouTubePlayer`, `MapView` ([Media](../native-components/media)) |
| `DragFresh` | `onRefresh` of `ScrollView` / `Screen` |
| `WebTextGlow`, `WebTextScale`, `WebTextWave` | `TextGlow`, `TextScale`, `TextWave` ([Motion](../native-components/motion)) |
| `createField` | `lupine.web` ([Forms](../essentials/forms)) |
| `uploadFile`, `downloadFile`, `blobToBase64` … | `lupine.core` ([uploadFile](../lupine.web.components-libs/upload-file)) |
| `PageTitle`, `MetaDescription`, `MetaData` | `setTitle`, `setMeta` (the server, the browser, the window of a desktop app) |
| `Icon`, `Redirect`, the themes (`baseThemes`, `lightThemes`, `darkThemes`, `webThemeVars`, `deriveWebTheme`) | `lupine.web` ([Icons](../essentials/icons), [Themes](../essentials/theme)) |
| `WebSvg` | `sanitizeSvgContent` ([Icons](../essentials/icons)) |
| `HtmlLoad` | an async page, or a signal |
| `downloadStream`, `downloadLink` | an `<a download>` (for a Blob: `URL.createObjectURL`) |
| `isSafeAreaSupported`, `backActionHelper`, `DomUtils`, `stopPropagation` | `env(safe-area-inset-top)` in CSS, `onBack`, `document.querySelector`, `e.stopPropagation()` |

In the pages of an admin of lupine.api, `adminUi` of `lupine.api/admin` has small helpers in the style of the admin: `confirmSheet`, `promptSheet`, `openDialog`, `buttonDialog`, `Pager`, `SearchBox`, `SelectBox`, `ActionMenu`, `Meter`.
