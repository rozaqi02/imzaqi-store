export function warn(...args) {
  if (import.meta.env.DEV) console.warn(...args);
}
