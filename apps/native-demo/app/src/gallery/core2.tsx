// What came with the core of 2026-12: transforms along one axis and in 3D, text with a gradient, the size of the text
// of a text area, where a video is, a gradient that cuts out of a canvas, the border of a scroll view.
import { Canvas, createSignal, Handle, ScrollView, Text, TextInput, Video, View } from 'lupine.native.core';
import clip from '../../assets/test.mp4';

export const [contentSize, setContentSize] = createSignal({ width: 0, height: 0 });
export const [areaText, setAreaText] = createSignal('one line');
export const [videoInfo, setVideoInfo] = createSignal({ duration: -1, position: -1, furthest: -1, progress: 0, buffering: '' });
export let core2Video: Handle;

const box = { width: 100, height: 40 } as const;
const label = { fontSize: 12, color: '#666666' } as const;

export const Core2 = () => (
  <View style={{ gap: 10 }}>
    <Text style={label}>scaleY 0.5, rotateX 80, rotateY 80, scaleX -1 (an arrow that points left)</Text>
    <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
      <View testID='x-scaley' style={{ ...box, backgroundColor: '#ff0000', scaleY: 0.5 }} />
      <View testID='x-rotx' style={{ ...box, backgroundColor: '#0000ff', rotateX: 80 }} />
      <View testID='x-roty' style={{ ...box, backgroundColor: '#00aa00', rotateY: 80 }} />
      <View testID='x-scalex' style={{ ...box, flexDirection: 'row', scaleX: -1 }}>
        <View style={{ width: 30, height: 40, backgroundColor: '#ff8800' }} />
        <View style={{ flex: 1, height: 40, backgroundColor: '#dddddd' }} />
      </View>
    </View>
    <Text style={label}>textGradient, red to blue</Text>
    <Text testID='x-grad' style={{ alignSelf: 'flex-start', fontSize: 34, fontWeight: '900', textGradient: 'linear-gradient(90deg, #ff0000, #0000ff)' }}>MMMMMMMM</Text>
    <Text style={label}>onContentSize of a text area</Text>
    <TextInput testID='x-area' multiline value={areaText} onChangeText={setAreaText} onContentSize={setContentSize} style={{ width: 200, height: 60, fontSize: 16 }} />
    <Text testID='x-area-size' style={label}>{() => `content ${Math.round(contentSize().width)}x${Math.round(contentSize().height)}`}</Text>
    <Text style={label}>Video: onLoad duration, onProgress, seek</Text>
    <Video
      testID='x-video' ref={(h) => (core2Video = h)} src={clip} muted resizeMode='contain' style={{ height: 80, backgroundColor: '#000000' }}
      onLoad={(s) => setVideoInfo({ ...videoInfo(), duration: s.duration })}
      onProgress={(p) => setVideoInfo({ ...videoInfo(), position: p.position, furthest: Math.max(videoInfo().furthest, p.position), progress: videoInfo().progress + 1, duration: videoInfo().duration > 0 ? videoInfo().duration : p.duration })}
      onBuffering={(b) => setVideoInfo({ ...videoInfo(), buffering: videoInfo().buffering + (b ? 'B' : 'b') })}
    />
    <Text testID='x-video-info' style={label}>{() => `duration ${videoInfo().duration.toFixed(2)} at ${videoInfo().position.toFixed(2)} (${videoInfo().progress})`}</Text>
    <Text style={label}>a canvas: red, then a gradient cuts it out (destination-out), more on the left</Text>
    <Canvas
      testID='x-cut' style={{ width: 200, height: 30, backgroundColor: '#ffffff' }}
      draw={(ctx) => {
        ctx.fillStyle = '#ff0000';
        ctx.fillRect(0, 0, 200, 30);
        ctx.globalCompositeOperation = 'destination-out';
        const g = ctx.createLinearGradient(0, 0, 200, 0);
        g.addColorStop(0, 'rgba(0,0,0,1)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 200, 30);
        ctx.globalCompositeOperation = 'source-over';
      }}
    />
    <Text style={label}>a scroll view with a border of 4 (magenta)</Text>
    <ScrollView testID='x-scroll' style={{ height: 60, width: 200, borderWidth: 4, borderColor: '#ff00ff', backgroundColor: '#ffffff' }}>
      <Text style={{ padding: 8 }}>inside the border</Text>
    </ScrollView>
  </View>
);
