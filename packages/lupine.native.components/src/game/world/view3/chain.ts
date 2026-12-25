import * as THREE from 'three';
import type { GLContext } from 'lupine.native.core';

// Many shapes of one material for the price of one: three.js sets up the program, the lights and the textures once, for a mesh
// that draws nothing, and the shapes follow with two calls of OpenGL each. (A mesh of its own costs about 0.12 ms of JS each,
// a link 0.01 ms.)

/** four numbers three times: `place`, `more` and `tone` of each copy */
export const LINK = 12;
export interface Link {
  attributes: { [name: string]: THREE.BufferAttribute };
  index: THREE.BufferAttribute;
  data: Float32Array;
  /** how many copies are drawn */
  n: number;
  most: number;
  /** what of the data has to be sent */
  dirty: number;
  shadow: boolean;
  buffers?: { [name: string]: any };
  vaos: Map<number, any>;
  resized: boolean;
}

export const createChain = (material: THREE.Material, depth: THREE.Material, first: Pick<Link, 'attributes' | 'index'>) => {
  const links: Link[] = [];
  const lead = new THREE.InstancedBufferGeometry();
  for (const k in first.attributes) lead.setAttribute(k, first.attributes[k]);
  ['place', 'more', 'tone'].forEach((k) => lead.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(4), 4)));
  lead.setIndex(first.index);
  lead.instanceCount = 0;
  const mesh = new THREE.Mesh(lead, material);
  mesh.customDepthMaterial = depth;
  mesh.frustumCulled = mesh.matrixAutoUpdate = false;
  mesh.castShadow = mesh.receiveShadow = true;

  const send = (gl: GLContext, l: Link) => {
    if (!l.buffers) {
      l.buffers = {};
      for (const k in l.attributes) {
        gl.bindBuffer(gl.ARRAY_BUFFER, (l.buffers[k] = gl.createBuffer()!));
        gl.bufferData(gl.ARRAY_BUFFER, l.attributes[k].array as Float32Array, gl.STATIC_DRAW);
      }
      l.buffers.index = gl.createBuffer()!;
      l.buffers.copies = gl.createBuffer()!;
    }
    if (!l.dirty) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, l.buffers.copies);
    if (l.resized) gl.bufferData(gl.ARRAY_BUFFER, l.data, gl.DYNAMIC_DRAW), (l.resized = false);
    else gl.bufferSubData(gl.ARRAY_BUFFER, 0, l.data, 0, l.dirty * LINK);
    l.dirty = 0;
  };
  const TYPE = (a: ArrayLike<number>) => (a instanceof Float32Array ? 5126 : a instanceof Int16Array ? 5122 : a instanceof Uint16Array ? 5123 : a instanceof Int8Array ? 5120 : 5121);
  const vaoOf = (gl: GLContext, l: Link, program: { id: number; getAttributes: () => { [name: string]: { location: number } } }) => {
    const old = l.vaos.get(program.id);
    if (old) return gl.bindVertexArray(old);
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const at = program.getAttributes();
    for (const k in l.attributes) {
      if (!at[k]) continue;
      const a = l.attributes[k];
      gl.bindBuffer(gl.ARRAY_BUFFER, l.buffers![k]);
      gl.enableVertexAttribArray(at[k].location);
      gl.vertexAttribPointer(at[k].location, a.itemSize, TYPE(a.array), a.normalized, 0, 0);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, l.buffers!.copies);
    ['place', 'more', 'tone'].forEach((k, i) => {
      if (!at[k]) return;
      gl.enableVertexAttribArray(at[k].location);
      gl.vertexAttribPointer(at[k].location, 4, gl.FLOAT, false, LINK * 4, i * 16);
      gl.vertexAttribDivisor(at[k].location, 1);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, l.buffers!.index);
    if (!l.vaos.size) gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, l.index.array as Uint16Array, gl.STATIC_DRAW);
    l.vaos.set(program.id, vao);
  };
  let used: GLContext | undefined;
  const rest = (renderer: THREE.WebGLRenderer, m: THREE.Material, shadow: boolean) => {
    const gl = (used = renderer.getContext() as GLContext);
    const program = (renderer.properties.get(m) as any).currentProgram;
    if (!program) return;
    const { render } = renderer.info;
    for (const l of links) {
      if (!l.n || (shadow && !l.shadow)) continue;
      send(gl, l);
      vaoOf(gl, l, program);
      const count = l.index.count;
      gl.drawElementsInstanced(gl.TRIANGLES, count, l.index.array instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0, l.n);
      render.calls++;
      render.triangles += (count / 3) * l.n;
    }
    // nothing that three.js binds from now on ends up in the last one
    gl.bindVertexArray(null);
  };
  mesh.onAfterRender = (renderer, _s, _c, _g, m) => rest(renderer as THREE.WebGLRenderer, m as THREE.Material, false);
  mesh.onAfterShadow = (renderer, _o, _c, _s, _g, m) => rest(renderer as THREE.WebGLRenderer, m as THREE.Material, true);
  return {
    mesh, links,
    add: (shape: Pick<Link, 'attributes' | 'index'>, shadow = true) => {
      const l: Link = { attributes: shape.attributes, index: shape.index, data: new Float32Array(0), n: 0, most: 0, dirty: 0, shadow, vaos: new Map(), resized: true };
      links.push(l);
      return l;
    },
    /** room for so many copies */
    room: (l: Link, n: number) => {
      if (n <= l.most) return;
      const old = l.data;
      l.most = Math.max(24, Math.ceil(n * 1.5));
      l.data = new Float32Array(l.most * LINK);
      l.data.set(old);
      l.resized = true;
    },
    dispose: () => {
      for (const l of links) {
        for (const k in l.buffers) used?.deleteBuffer(l.buffers[k]);
        for (const v of l.vaos.values()) used?.deleteVertexArray(v);
      }
      links.length = 0;
    },
  };
};
