# lupine.native.core

Native apps for **iOS, Android, macOS and Windows**, and the same app as a web page, from one TSX code base with the signals of [lupine.core](https://www.npmjs.com/package/lupine.core). The controls are those of each platform (UIKit, AppKit, Android views; Direct2D and DirectWrite on Windows; the DOM on the web); no virtual DOM, no web view, no compiler of its own.

```tsx
import { Button, createSignal, Text, View } from 'lupine.native.core';
import { runApp } from 'lupine.native.core/native'; // on the web: 'lupine.native.core/web'

const App = () => {
  const [count, setCount] = createSignal(0);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <Text style={{ fontSize: 24 }}>{() => `count: ${count()}`}</Text>
      <Button title='Add' onPress={() => setCount(count() + 1)} />
    </View>
  );
};

runApp(App);
```

```bash
npx lupine-native doctor                       # what is missing on this computer
npx lupine-native ios --app=. --run            # also: android, macos, windows, web
npx lupine-native dev ios --app=.              # hot reload: new code from the dev server whenever a source changes
npx lupine-native test macos --app=.           # the app's own tests on a platform
npx lupine-native ios --app=. --open          # the project in Xcode (android: Android Studio)
npx lupine-native ios --app=. --ipa --release --device --team=<id> && npx lupine-native ios --app=. --upload   # TestFlight
npx lupine-native docker android --app=.       # Android and Windows without installing their tools
```

- **Standard components**: View, ScrollView, List, Text, TextInput, Button, Switch, Slider, Image, Canvas (2D), GL (WebGL 2, three.js as it is), Video, Camera, WebView; flexbox layout (Yoga), gestures, animations.
- **Platform functions**: files, fetch and WebSocket, Web Audio with low latency, the microphone, notifications, location, biometrics, sharing, the clipboard, windows and menus on desktops.
- **The engine is part of the program**: Hermes is built from source and linked in, the app is bytecode. A release build is 4 to 6 MB. QuickJS: `--engine=quickjs`.
- **JavaScript runs on the UI thread**: an event, what it changes and one layout are one step.

Components: [lupine.native.components](https://www.npmjs.com/package/lupine.native.components). SDKs: [lupine.native.plugins](https://www.npmjs.com/package/lupine.native.plugins). Documentation: https://uuware.github.io/lupine.js/en/native/overview

MIT. Part of [lupine.js](https://github.com/uuware/lupine.js).
