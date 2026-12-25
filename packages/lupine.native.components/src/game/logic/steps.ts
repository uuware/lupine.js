/** dt (ms) -> how many steps of `step` ms; what is left is kept. At most `max`, so that a pause isn't made up for. */
export const fixedSteps = (step: number, max = 8) => {
  let owed = 0;
  return (dt: number): { steps: number; rest: number } => {
    owed = Math.min(owed + dt, step * max);
    const steps = Math.floor(owed / step + 1e-9);
    owed -= steps * step;
    return { steps, rest: Math.max(0, owed) / step };
  };
};

/** 65 -> 1:05, 3665 -> 1:01:05 */
export const formatTime = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds));
  const two = (n: number) => String(n).padStart(2, '0');
  return s < 3600 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
};
