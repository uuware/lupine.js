# lupine.native.components

Components for [lupine.native.core](https://www.npmjs.com/package/lupine.native.core) apps, the same on iOS, Android, macOS, Windows and the web: themes (light, dark and more), texts in many languages, a router with page transitions, tabs, drawers, dialogs, action sheets, toasts, forms with checks, date and time pickers, lists, tables, charts, markdown, a QR code generator, an image viewer, and what casual games need (`lupine.native.components/game`: boards, dragging, undo, sounds, levels, settings; and `game/logic`, `game/physics`, `game/stage`, `game/sound`, `game/three`: solvers, 2D physics, thousands of sprites, music, three.js).

```tsx
import { Button, router, Toast } from 'lupine.native.components';

<Button title='Save' onPress={() => Toast.success('Saved')} />;
<Button title='Details' onPress={() => router.push('/details')} />;
```

The colors come from the theme (`col('text')` is a function, so a change of the theme updates everything). Only what is used gets into the bundle.

[Documentation](https://uuware.github.io/lupine.js/en/native-components/overview) · the demo: `apps/native-demo` of the repository.

MIT. Part of [lupine.js](https://github.com/uuware/lupine.js).
