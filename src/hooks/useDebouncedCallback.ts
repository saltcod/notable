import { useCallback, useEffect, useRef } from "react";

/**
 * Returns a stable debounced version of `fn`. Calls coalesce within `delay`ms;
 * any pending call is flushed on unmount so we never lose the last edit.
 */
export function useDebouncedCallback<Args extends unknown[]>(
  fn: (...args: Args) => void,
  delay: number,
): (...args: Args) => void {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(fn);
  const pending = useRef<Args | null>(null);

  // Always call the freshest closure without resetting the timer.
  useEffect(() => {
    latest.current = fn;
  }, [fn]);

  useEffect(() => {
    return () => {
      if (timer.current) {
        clearTimeout(timer.current);
        if (pending.current) latest.current(...pending.current);
      }
    };
  }, []);

  return useCallback(
    (...args: Args) => {
      pending.current = args;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        pending.current = null;
        latest.current(...args);
      }, delay);
    },
    [delay],
  );
}
