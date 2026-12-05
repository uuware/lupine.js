import { context, setPage } from './app';
import { rawChecks } from './checks';
import { setPart } from '../home';

// the same checks in the browser, to see that they are right
export const run = () => {
  setPart('three');
  setPage('raw');
  const timer = setInterval(() => {
    const gl = context();
    if (!gl) return;
    clearInterval(timer);
    rawChecks(gl, (name, actual, expected = true) => {
      const ok = typeof expected === 'function' ? expected(actual) : actual === expected;
      console.log(`TEST ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` -> ${actual}, expected ${expected}`}`);
    });
    console.log('TEST RESULT');
  }, 100);
};
