import { Canvas, Child, createOffscreen, createSignal, GL, GLContext, onFrame, Text, View } from 'lupine.native.core';

const Section = (p: { title: string; children?: Child }) => (
  <View style={{ gap: 8, padding: 12, borderRadius: 12, backgroundColor: '#ffffff', boxShadow: '0 2px 8px rgba(0,0,0,0.15)' }}>
    <Text style={{ fontSize: 16, fontWeight: '700', color: '#222222' }}>{p.title}</Text>
    {p.children}
  </View>
);
const note = { fontSize: 13, color: '#666666' };

export const [graphics, setGraphics] = createSignal<GLContext | null>(null);

const spinning = (gl: GLContext) => {
  const p = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, '#version 300 es\nuniform float turn, aspect; out vec3 c; void main() { float a = turn + float(gl_VertexID) * 2.0944; c = vec3(gl_VertexID == 0, gl_VertexID == 1, gl_VertexID == 2); gl_Position = vec4(cos(a) * 0.8 / aspect, sin(a) * 0.8, 0.0, 1.0); }'],
    [gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float; in vec3 c; out vec4 color; void main() { color = vec4(c, 1.0); }'],
  ] as const) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  gl.useProgram(p);
  const [turn, aspect] = [gl.getUniformLocation(p, 'turn'), gl.getUniformLocation(p, 'aspect')];
  return (time: number) => {
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(turn, time / 700);
    gl.uniform1f(aspect, gl.drawingBufferWidth / gl.drawingBufferHeight);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
};

const Triangle = () => {
  let draw: ((time: number) => void) | undefined;
  onFrame((now) => draw?.(now));
  return (
    <Section title='GL'>
      <GL
        testID='gl' style={{ height: 180, borderRadius: 12, overflow: 'hidden' }} onError={(e) => setGraphics({ error: e } as any)}
        onContext={(gl) => {
          gl.clearColor(0.1, 0.12, 0.2, 1);
          draw = spinning(gl);
          setGraphics(gl);
        }}
      >
        <Text style={{ position: 'absolute', left: 12, top: 8, color: '#ffffff' }}>text over it</Text>
      </GL>
      <View style={{ flexDirection: 'row', height: 40 }}>
        <GL
          style={{ flex: 1 }}
          onContext={(gl) => {
            gl.clearColor(1, 0.4, 0.2, 1);
            gl.clear(gl.COLOR_BUFFER_BIT);
          }}
        />
        <View style={{ flex: 1, backgroundColor: 'rgb(255, 102, 51)' }} />
        <Canvas style={{ flex: 1 }} draw={(ctx, { width, height }) => ((ctx.fillStyle = 'rgb(255, 102, 51)'), ctx.fillRect(0, 0, width, height))} />
      </View>
      <Text style={note}>GL, View, Canvas: the same color</Text>
    </Section>
  );
};

/** a picture, what getImageData reads of it, turned into a negative */
const Pixels = () => (
  <Section title='getImageData, putImageData'>
    <Canvas
      style={{ height: 110 }}
      draw={(ctx) => {
        const off = createOffscreen(120, 90);
        const c = off.context;
        c.fillStyle = '#1677ff';
        c.fillRect(0, 0, 120, 90);
        c.fillStyle = '#ffd400';
        c.beginPath();
        c.arc(60, 45, 34, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#000000';
        c.font = 'bold 22px sans-serif';
        c.textAlign = 'center';
        c.fillText('像素', 60, 53);
        ctx.drawImage(off as any, 10, 10);
        const image = c.getImageData(0, 0, 120, 90);
        for (let i = 0; i < image.data.length; i++) if (i % 4 < 3) image.data[i] = 255 - image.data[i];
        c.putImageData(image, 0, 0);
        ctx.drawImage(off as any, 150, 10);
        c.clearRect(30, 20, 60, 50);
        ctx.globalAlpha = 0.6;
        ctx.drawImage(off as any, 290, 10);
      }}
    />
  </Section>
);

export const Graphics = () => [<Triangle />, <Pixels />];
