import { createSignal, Text, TextInput, View } from 'lupine.native.core';

// How a real finger and a real keyboard feel (the tests ask the phone for them: FINGER lines, see index.test.tsx)

export interface Moved {
  /** when the handler ran (Date.now) */
  at: number;
  /** the event's own time */
  time: number;
}
export const moves: Moved[] = [];
export const typed: Record<string, string[]> = { digits: [], upper: [] };
export const handles: Record<string, any> = {};
const [ended, setEnded] = createSignal(0);
export { ended };

const note = { color: '#666666', fontSize: 12 };
const field = { backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#cccccc', borderRadius: 6, padding: 8 };

const Drag = () => {
  const [x, setX] = createSignal(20);
  const [y, setY] = createSignal(20);
  let from = [0, 0];
  let start = [0, 0];
  return (
    <View style={{ height: 260, backgroundColor: '#eef3ff', borderRadius: 10 }}>
      <View
        testID='box' ref={(h) => (handles.box = h)} grabTouches
        onTouch={(e) => {
          if (e.type === 'start') return void ((from = [x(), y()]), (start = [e.point.pageX, e.point.pageY]));
          if (e.type !== 'move') return void setEnded((n) => n + 1);
          const m: Moved = { at: Date.now(), time: e.time };
          moves.push(m);
          setX(from[0] + e.point.pageX - start[0]);
          setY(from[1] + e.point.pageY - start[1]);
        }}
        style={{ position: 'absolute', left: x, top: y, width: 64, height: 64, borderRadius: 12, backgroundColor: '#1677ff' }}
      />
      <Text style={{ ...note, position: 'absolute', left: 8, bottom: 6 }}>drag the blue box</Text>
    </View>
  );
};

const Inputs = () => {
  const [digits, setDigits] = createSignal('');
  const [upper, setUpper] = createSignal('');
  return (
    <View style={{ gap: 8 }}>
      <TextInput
        testID='digits' ref={(h) => (handles.digits = h)} value={digits} placeholder='digits only' style={field}
        onChangeText={(t) => (typed.digits.push(t), setDigits(t.replace(/\D/g, '')))}
      />
      <TextInput
        testID='upper' ref={(h) => (handles.upper = h)} value={upper} placeholder='upper case' style={field}
        onChangeText={(t) => (typed.upper.push(t), setUpper(t.toUpperCase()))}
      />
    </View>
  );
};

export const App = () => (
  <View style={{ flex: 1, padding: 16, paddingTop: 60, gap: 16, backgroundColor: '#f7f7f9' }}>
    <Drag />
    <Inputs />
  </View>
);
