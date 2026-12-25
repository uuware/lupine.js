const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { describe, it } = require('node:test');
const { faster } = require('./three');

const build = path.dirname(require.resolve('three'));
const read = (name) => fs.readFileSync(path.join(build, name), 'utf8');
/** the functions between two others of three, with its shader chunks */
const parts = (text, chunks) => {
  const from = text.indexOf('\nfunction replaceLightNums(');
  const to = text.indexOf('\n// Unroll Loops');
  return new Function('ShaderChunk', `${text.slice(from, to)}\nreturn { replaceLightNums, resolveIncludes };`)(chunks);
};

describe('three.js in apps', () => {
  it('makes the same shaders', async () => {
    const { ShaderChunk, ShaderLib } = await import('three');
    const text = read('three.module.js');
    const changed = faster(text, 'three.module.js');
    assert.ok(!changed.includes('/NUM_SUN_LIGHTS/g') && !changed.includes('replace( includePattern, includeReplacer )'), 'this version of three looks different: see three.js');
    const [before, after] = [parts(text, ShaderChunk), parts(changed, ShaderChunk)];
    const names = ['SunLights', 'DirLights', 'SpotLights', 'SpotLightMaps', 'RectAreaLights', 'PointLights', 'HemiLights', 'SunLightShadows', 'DirLightShadows', 'SpotLightShadowsWithMaps', 'SpotLightShadows', 'PointLightShadows', 'LightProbeGrids'];
    const numbers = Object.fromEntries(names.map((n, i) => [`num${n}`, i + 2]));
    const sources = Object.values(ShaderLib).flatMap((s) => [s.vertexShader, s.fragmentShader]);
    sources.push('', 'void main() {}', '// #include <common>\n\t #include  <common>\nNUM_ NUM_DIR_LIGHT NUM_SPOT_LIGHT_SHADOWS_WITH_MAPSNUM_SPOT_LIGHT_SHADOWS NUM_SPOT_LIGHT_COORDS NUM_');
    for (const source of sources) {
      const whole = before.resolveIncludes(source);
      assert.equal(after.resolveIncludes(source), whole);
      assert.equal(after.replaceLightNums(whole, numbers), before.replaceLightNums(whole, numbers));
    }
    assert.throws(() => after.resolveIncludes('#include <nothing_like_it>'), /Can not resolve/);
  });
  it('makes the same typed arrays', () => {
    const changed = faster(read('three.core.js'), 'three.core.js');
    const typedOf = new Function(`${changed.slice(changed.lastIndexOf('function typedOf('))}\nreturn typedOf;`)();
    assert.ok(changed.split('typedOf( ').length > 6);
    assert.deepEqual(typedOf(Float32Array, [1, 2.5, -3]), new Float32Array([1, 2.5, -3]));
    assert.deepEqual(typedOf(Uint16Array, 4), new Uint16Array(4));
    const from = new Float32Array([1, 2]);
    assert.notEqual(typedOf(Float32Array, from), from);
    assert.deepEqual(typedOf(Float32Array, from), from);
  });
  it('leaves other versions alone', () => {
    assert.equal(faster('function replaceLightNums( a ) {\n\treturn a;\n}', 'three.module.js'), 'function replaceLightNums( a ) {\n\treturn a;\n}');
  });
});
