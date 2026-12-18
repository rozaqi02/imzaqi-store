export function rafThrottle(fn) {
  let frame = null;
  let lastArgs = null;
  let lastThis = null;

  const throttled = function (...args) {
    lastArgs = args;
    lastThis = this;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      fn.apply(lastThis, lastArgs);
      frame = null;
    });
  };

  throttled.cancel = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = null;
  };

  return throttled;
}
