import { createSignal, gesture, Handle, ScrollView, Text, TextInput, View } from 'lupine.native.core';

// What a finger reaches and what it scrolls.

export const [log, setLog] = createSignal('');
export const [front, setFront] = createSignal(true);
export const [snapped, setSnapped] = createSignal(-1);
export const [at, setAt] = createSignal({ page: 0, list: 0, wheel: 0 });
export const handles: { [name: string]: Handle } = {};

const note = { fontSize: 13, color: '#666666' };
const box = { position: 'absolute', width: 70, height: 44, borderRadius: 8 } as const;
const row = { flexDirection: 'row', gap: 16 } as const;

export const Touch = () => (
  <View style={{ padding: 12, borderRadius: 12, backgroundColor: '#ffffff' }}>
    <ScrollView ref={(h) => (handles.page = h)} onScroll={(s) => setAt({ ...at(), page: s.y })} style={{ height: 420 }}>
      <View style={{ gap: 12, paddingBottom: 300 }}>
        <Text testID='touch-log' style={note}>{() => `${log()} | ${snapped()}`}</Text>
        <View style={row}>
          <View style={{ width: 110, height: 64 }}>
            <View testID='z-a' onPress={() => setLog('a')} style={{ ...box, left: 0, top: 0, backgroundColor: '#e5383b', zIndex: () => (front() ? 1 : 0) }} />
            <View testID='z-b' onPress={() => setLog('b')} style={{ ...box, left: 30, top: 18, backgroundColor: '#1677ff' }} />
            <View testID='z-probe' pointerEvents='none' style={{ position: 'absolute', left: 40, top: 25, width: 20, height: 10 }} />
          </View>
          <View testID='cover' style={{ width: 110, height: 64 }}>
            <View testID='under' onPress={() => setLog('under')} style={{ width: 70, height: 64, borderRadius: 8, backgroundColor: '#d6ffd9' }} />
            <View pointerEvents='box-none' style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.1)' }}>
              <View testID='over' onPress={() => setLog('over')} style={{ position: 'absolute', right: 0, top: 10, width: 34, height: 34, backgroundColor: '#ffd400' }} />
            </View>
          </View>
          <View style={{ width: 64, height: 64, borderRadius: 20, borderWidth: 4, borderColor: '#333333', overflow: 'hidden' }}>
            <View style={{ flex: 1, backgroundColor: '#ffd6d6' }} />
          </View>
        </View>
        <TextInput testID='field' placeholder='a tap beside it closes the keyboard' />
        <View style={row}>
          <ScrollView testID='snap' ref={(h) => (handles.snap = h)} snapInterval={40} onSnap={setSnapped} onScroll={(s) => setAt({ ...at(), wheel: s.y })} style={{ width: 110, height: 120, backgroundColor: '#f0f4ff' }}>
            {Array.from({ length: 30 }, (_, i) => <View style={{ height: 40, justifyContent: 'center', paddingHorizontal: 10 }}><Text>{`stop ${i}`}</Text></View>)}
          </ScrollView>
          <ScrollView ref={(h) => (handles.list = h)} onScroll={(s) => setAt({ ...at(), list: s.y })} style={{ width: 130, height: 120, backgroundColor: '#f6f6f8' }}>
            {Array.from({ length: 30 }, (_, i) => <View style={{ height: 30, justifyContent: 'center', paddingHorizontal: 10 }}><Text>{`inside ${i}`}</Text></View>)}
          </ScrollView>
        </View>
        <ScrollView horizontal snapInterval={120} onSnap={setSnapped} ref={(h) => (handles.cards = h)} style={{ height: 60 }}>
          {Array.from({ length: 8 }, (_, i) => <View style={{ width: 110, height: 60, marginRight: 10, borderRadius: 8, backgroundColor: '#e8f1ff', alignItems: 'center', justifyContent: 'center' }}><Text>{`card ${i}`}</Text></View>)}
        </ScrollView>
        <View
          ref={(h) => (handles.grab = h)} grabTouches='x' onTouch={gesture({ axis: 'x', onPan: (g) => setLog(`pan ${Math.round(g.dx)}`) })}
          style={{ height: 60, borderRadius: 8, backgroundColor: '#eeeaff', alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={note}>sideways: mine; up and down: scrolls</Text>
        </View>
      </View>
    </ScrollView>
  </View>
);
