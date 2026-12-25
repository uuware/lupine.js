/** From 0 to 1, for tweens and for what is drawn from a time: ease.outBack(0.5). */
export const ease = {
  linear: (t: number) => t,
  in: (t: number) => t * t * t,
  out: (t: number) => 1 - (1 - t) ** 3,
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2),
  /** goes a little too far and comes back */
  outBack: (t: number) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
  inBack: (t: number) => 2.70158 * t * t * t - 1.70158 * t * t,
  outElastic: (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 2 ** (-10 * t) * Math.sin(((t * 10 - 0.75) * 2 * Math.PI) / 3) + 1),
  outBounce: (t: number): number => {
    if (t < 1 / 2.75) return 7.5625 * t * t;
    if (t < 2 / 2.75) return 7.5625 * (t - 1.5 / 2.75) ** 2 + 0.75;
    if (t < 2.5 / 2.75) return 7.5625 * (t - 2.25 / 2.75) ** 2 + 0.9375;
    return 7.5625 * (t - 2.625 / 2.75) ** 2 + 0.984375;
  },
  /** up to 1 and back to 0: a hop */
  hop: (t: number) => 4 * t * (1 - t),
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Goes after a target whatever the length of the frames: x = approach(x, target, 12, dt). speed: per second. */
export const approach = (from: number, to: number, speed: number, seconds: number) => to + (from - to) * Math.exp(-speed * seconds);

/** A spring: feed the target and the seconds, read x. stiffness 180, damping 12: a lively one. */
export const createSpring = (x = 0, o: { stiffness?: number; damping?: number } = {}) => {
  const [k, d] = [o.stiffness ?? 180, o.damping ?? 12];
  const spring = {
    x, v: 0,
    update(target: number, seconds: number) {
      // small steps: long frames don't make it explode
      const n = Math.max(1, Math.ceil(seconds / 0.008));
      const dt = seconds / n;
      for (let i = 0; i < n; i++) {
        spring.v += (k * (target - spring.x) - d * spring.v) * dt;
        spring.x += spring.v * dt;
      }
      return spring.x;
    },
    /** a push */
    kick: (v: number) => (spring.v += v),
  };
  return spring;
};
