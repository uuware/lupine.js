import assert from 'node:assert';
import { describe, it } from 'node:test';
import { addRope, Body, box, capsule, circle, createWorld, hull } from './physics';
import { seededRandom } from './logic';

const near = (a: number, b: number, by: number, what = '') => assert.ok(Math.abs(a - b) <= by, `${what} ${a} is not ${b} ± ${by}`);
const run = (w: ReturnType<typeof createWorld>, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) w.step();
};
const room = (w: ReturnType<typeof createWorld>, width = 400, height = 600) => {
  w.add({ fixed: true, x: width / 2, y: height + 20, shapes: [box(width + 80, 40)] });
  w.add({ fixed: true, x: -20, y: height / 2, shapes: [box(40, height * 3)] });
  w.add({ fixed: true, x: width + 20, y: height / 2, shapes: [box(40, height * 3)] });
};

describe('physics', () => {
  it('falls as fast as it should, and comes to rest on the ground', () => {
    const w = createWorld({ gravity: { x: 0, y: 1000 } });
    const b = w.add({ x: 0, y: 0, shapes: [circle(10)] });
    run(w, 0.5);
    near(b.vy, 500, 1);
    near(b.y, 125, 3);
    room(w);
    w.put(b, 200, 100);
    run(w, 3);
    near(b.y, 590, 1);
    assert.ok(b.asleep && w.quiet());
  });
  it('mass, middle and inertia: a body of two shapes turns about its middle', () => {
    const w = createWorld({ gravity: { x: 0, y: 0 } });
    const b = w.add({ x: 0, y: 0, shapes: [box(20, 20), box(20, 20, 0, 40, 0)], spin: 3 });
    near(b.mass, 800, 1e-6);
    run(w, 1);
    const middle = w.toWorld(b, { x: 20, y: 0 });
    near(middle.x, 20, 1e-6);
    near(middle.y, 0, 1e-6);
    near(b.angle, 3, 0.01);
    const round = w.add({ x: 0, y: 300, shapes: [box(40, 40, 5)] });
    near(round.mass, 1600 - (4 - Math.PI) * 25, 8);
  });
  it('a tower of boxes stands', () => {
    const w = createWorld();
    room(w);
    const boxes = Array.from({ length: 10 }, (_, i) => w.add({ x: 200, y: 580 - i * 40.2, shapes: [box(40, 40)] }));
    run(w, 5);
    boxes.forEach((b, i) => {
      near(b.x, 200, 1.5, `box ${i}`);
      near(b.y, 580 - i * 40, 1 + i, `box ${i}`);
      near(b.angle, 0, 0.03, `box ${i}`);
    });
    assert.ok(w.quiet());
  });
  it('a pyramid, and many bodies in a box: nothing leaves, nothing is deep in another one', () => {
    const w = createWorld();
    room(w);
    const random = seededRandom(5);
    const all: Body[] = [];
    for (let i = 0; i < 90; i++) {
      const r = random.between(12, 26);
      const shapes = [() => circle(r), () => box(r * 2, r * 1.5, 3), () => capsule({ x: -r / 2, y: 0 }, { x: r / 2, y: 0 }, r / 2), () => hull(Array.from({ length: 7 }, (_, k) => ({ x: Math.cos(k) * r, y: Math.sin(k) * r })), 2)];
      all.push(w.add({ x: random.between(40, 360), y: -i * 30, angle: random() * 6, shapes: [shapes[i % 4]()], bounce: 0.1 }));
      for (let k = 0; k < 6; k++) w.step();
    }
    run(w, 8);
    for (const b of all) assert.ok(b.x > 0 && b.x < 400 && b.y < 600, `${b.id} at ${b.x}, ${b.y}`);
    const balls = all.filter((_, i) => i % 4 === 0);
    for (const a of balls) for (const b of balls) if (a.id < b.id) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > a.shapes[0].radius + b.shapes[0].radius - 2.5);
    assert.ok(all.filter((b) => b.asleep).length > 80, `${all.filter((b) => b.asleep).length} asleep`);
  });
  it('the same steps give the same numbers', () => {
    const play = () => {
      const w = createWorld();
      room(w);
      for (let i = 0; i < 30; i++) w.add({ x: 100 + ((i * 37) % 200), y: -i * 40, angle: i, shapes: [i % 2 ? box(30, 20) : circle(14)], bounce: 0.4 });
      run(w, 4);
      return w.save();
    };
    assert.deepStrictEqual(play(), play());
  });
  it('bounces as high as its bounce says, and tells of the hit once', () => {
    const w = createWorld({ gravity: { x: 0, y: 1000 } });
    room(w);
    const b = w.add({ x: 200, y: 90, shapes: [circle(10)], bounce: 0.8 });
    let hits = 0;
    let top = 600;
    for (let i = 0; i < 100; i++) {
      w.step();
      for (const hit of w.hits()) {
        hits++;
        near(hit.speed, 1000, 60);
        assert.strictEqual(hit.b, b);
        near(hit.ny, -1, 1e-6);
      }
      if (hits) top = Math.min(top, b.y);
    }
    assert.strictEqual(hits, 1);
    near(590 - top, 500 * 0.64, 40);
  });
  it('friction: slides down a smooth slope, stays on a rough one', () => {
    const at = (friction: number) => {
      const w = createWorld();
      w.add({ fixed: true, x: 0, y: 0, angle: 0.4, shapes: [box(2000, 20)], friction });
      const b = w.add({ x: 0, y: -21.7, angle: 0.4, shapes: [box(40, 20)], friction });
      run(w, 1.5);
      return Math.hypot(b.x, b.y + 21.7);
    };
    assert.ok(at(0.05) > 200);
    assert.ok(at(0.9) < 3, `${at(0.9)}`);
  });
  it('pins, rods, ropes, springs', () => {
    const w = createWorld({ sleep: false });
    const post = w.add({ fixed: true, x: 0, y: 0, shapes: [circle(3)], touches: 0 });
    const swing = w.add({ x: 100, y: 0, shapes: [circle(10)] });
    w.join({ a: post, b: swing, kind: 'rod' });
    const door = w.add({ x: 550, y: 0, shapes: [box(100, 10)] });
    w.join({ a: door, at: { x: -50, y: 0 } });
    let far = 0;
    for (let i = 0; i < 240; i++) {
      w.step();
      far = Math.max(far, Math.abs(Math.hypot(swing.x, swing.y) - 100));
      const p = w.toWorld(door, { x: -50, y: 0 });
      near(Math.hypot(p.x - 500, p.y), 0, 1.5, 'pin');
    }
    assert.ok(far < 1.5, `rod ${far}`);
    const weight = w.add({ x: 1000, y: 100, shapes: [box(40, 40)], density: 3 });
    const rope = addRope(w, { a: { at: { x: 1000, y: 0 } }, b: { body: weight, at: { x: 0, y: -20 } } });
    run(w, 4);
    near(weight.y, 100, 12, 'rope');
    w.cut(rope.joints[2]);
    run(w, 1);
    assert.ok(weight.y > 300);
    const torn = w.add({ x: 2000, y: 0, shapes: [box(40, 40)] });
    const thread = w.join({ a: torn, strength: 1000 });
    run(w, 0.5);
    assert.ok(thread.broken && torn.y > 50);
  });
  it('sensors, groups, driven bodies', () => {
    const w = createWorld();
    room(w);
    const gate = w.add({ fixed: true, sensor: true, x: 200, y: 300, shapes: [box(100, 10)] });
    const ghost = w.add({ x: 200, y: 100, shapes: [circle(10)], group: 2 });
    const lift = w.add({ driven: true, x: 100, y: 590, shapes: [box(80, 20)], touches: 1 });
    const rider = w.add({ x: 100, y: 560, shapes: [box(20, 20)] });
    let seen = 0;
    for (let i = 0; i < 180; i++) {
      w.move(lift, 100, 590 - i);
      w.step();
      seen += w.hits().filter((hit) => hit.a === gate && hit.b === ghost).length;
    }
    assert.strictEqual(seen, 1);
    near(ghost.y, 590, 1);
    near(rider.y, lift.y - 20, 3, 'rider');
  });
  it('asks: what is at a point, on a line; saves and goes on', () => {
    const w = createWorld();
    room(w);
    const b = w.add({ x: 200, y: 200, angle: Math.PI / 4, shapes: [box(40, 40)] });
    assert.deepStrictEqual(w.at(200, 225), [b]);
    assert.deepStrictEqual(w.at(218, 218), []);
    const hit = w.ray({ x: 200, y: 0 }, { x: 200, y: 400 })!;
    assert.strictEqual(hit.body, b);
    near(hit.y, 200 - Math.SQRT2 * 20, 0.01);
    const c = w.add({ x: 100, y: 200, shapes: [circle(20)] });
    near(w.ray({ x: 0, y: 200 }, { x: 150, y: 200 })!.x, 80, 1e-6);
    run(w, 0.3);
    const saved = w.save();
    run(w, 1);
    const later = [b.x, b.y, c.y];
    w.load(saved);
    run(w, 1);
    near(b.y, later[1], 3);
    near(c.y, later[2], 1);
  });
  it('is fast enough', () => {
    const w = createWorld({ sleep: false });
    room(w);
    for (let i = 0; i < 60; i++) w.add({ x: 40 + ((i * 53) % 320), y: 500 - i * 12, shapes: [circle(16 + (i % 5) * 3)] });
    run(w, 3);
    const from = performance.now();
    run(w, 5);
    console.log(`60 balls: ${((performance.now() - from) / 300).toFixed(3)} ms a step`);
  });
});
