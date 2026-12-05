# Mobile interactions on web pages

The components for phones (and every other platform) are in `lupine.native.components`; a page of lupine.web shows them as they are (one renderer). The old web-only versions (`SliderFrame`, `HeaderWithBackFrame`, `ActionSheet...Promise`, `NotificationMessage`, `backActionHelper`) are gone from `lupine.web.components`.

## 1. Questions and messages (instead of `alert`, `confirm`, `prompt`)

**Never use the browser's `alert()`, `confirm()` or `prompt()`.** Use the Promise style of `lupine.native.components`; in a page of lupine.web without an `OverlayHost` they make one of their own over the page:

```typescript
import { ActionSheet, MessageBox, Toast } from 'lupine.native.components';

const index = await ActionSheet.select({ title: 'Delete this record?', options: ['Delete', 'Edit'], destructive: 0 }); // -1: cancelled
if (index === 0) { /* delete */ }

const ok = await MessageBox.confirm({ title: 'Delete', message: 'This can’t be undone', destructive: true });
await MessageBox.alert({ message: 'Saved' });
const name = await MessageBox.prompt({ title: 'Nickname', value: '', required: true }); // null: cancelled
Toast.success('Saved'); // Toast.error / warning / info
```

`ActionSheet.select` with `options: [{ label, value }]` gives the value (`null` when cancelled).

## 2. Pages that slide in, the back button

For app-like pages use `Screen`, `Header`, `Pages` (a stack of pages: `router.push('/item/1')`, `router.back()`), `SlidePanel`, `BottomSheet`, `SideMenu` and `BottomTabBar` of `lupine.native.components`. `onBack(fn)` of `lupine.native.core` handles the hardware back button and the back gesture (the open sheet or panel first).

## 3. In the admin of lupine.api

`adminUi` of `lupine.api/admin` has helpers in the style of the admin: `confirmSheet(text)`, `promptSheet(text, value)`, `openDialog({ title, content, footer })`, `buttonDialog({ title, buttons, handleClicked, children })`, `Pager`, `SearchBox`, `SelectBox`, `ActionMenu`, `Meter`.
