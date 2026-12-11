import { Child, createSignal, insets, onBack, ScrollView, Text, View } from 'lupine.native.core';
import { App as Basics } from './basics/app';
import { App as Board } from './board/app';
import { App as Components } from './components/app';
import { App as Gallery } from './gallery/gallery';
import { App as Notes } from './notes/app';
import { App as Plugins } from './plugins/plugins';
import { App as Three } from './three/app';

// One app with everything: a page for each part, chosen here. Each part has its own tests (src/<part>/index.test.tsx).
export const parts: { id: string; title: string; text: string; page: () => Child }[] = [
  { id: 'basics', title: 'Basics', text: 'signals, a field, a list, a clock: the same file on every platform', page: Basics },
  { id: 'components', title: 'Components', text: 'lupine.native.components: forms, pickers, lists, navigation, charts, games, themes', page: Components },
  { id: 'gallery', title: 'Platform', text: 'text, canvas, media, files, network, device, touch, windows', page: Gallery },
  { id: 'three', title: '3D', text: 'three.js on OpenGL ES / WebGL', page: Three },
  { id: 'notes', title: 'Notes', text: 'notes on the server: the API of this app (apps/native-demo/api)', page: Notes },
  { id: 'board', title: 'Whiteboard', text: 'drawing together: a WebSocket of the API of this app, up to 10 people', page: Board },
  { id: 'plugins', title: 'Plugins', text: 'WeChat, Alipay, Google, purchases, AdMob: with --variant=plugins', page: Plugins },
];

export const [part, setPart] = createSignal('');

const Menu = () => (
  <ScrollView style={{ flex: 1, backgroundColor: '#f0f0f3' }}>
    <View style={{ padding: 16, paddingTop: () => insets().top + 16, gap: 12 }}>
      <Text style={{ fontSize: 26, fontWeight: 'bold', color: '#222222' }}>Lupine demo</Text>
      {parts.map((p) => (
        <View testID={`part-${p.id}`} onPress={() => setPart(p.id)} style={{ backgroundColor: '#ffffff', borderRadius: 12, padding: 14, gap: 4 }}>
          <Text style={{ fontSize: 18, fontWeight: '600', color: '#1677ff' }}>{p.title}</Text>
          <Text style={{ fontSize: 14, color: '#555555' }}>{p.text}</Text>
        </View>
      ))}
    </View>
  </ScrollView>
);

/** back to the menu: a small button in the corner, so that the page keeps all of its room */
const Back = () => (
  <View testID='back-to-menu' onPress={() => setPart('')} style={{ position: 'absolute', left: 12, bottom: () => insets().bottom + 12, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}>
    <Text style={{ color: '#ffffff', fontSize: 22, marginTop: -2 }}>‹</Text>
  </View>
);

export const App = () => (
  <View style={{ flex: 1 }}>
    {() => {
      const p = parts.find((x) => x.id === part());
      // the back button (Android, a mini program): back to the menu; a part's own handlers come later, so they are asked first
      if (p) onBack(() => void setPart(''));
      return p ? (
        <View style={{ flex: 1 }}>
          {p.page()}
          <Back />
        </View>
      ) : (
        <Menu />
      );
    }}
  </View>
);
