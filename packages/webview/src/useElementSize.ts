import { useCallback, useState } from 'react';

/**
 * The current size of an element. Returns a "callback ref": React calls it when the element
 * appears, which also works for elements that are rendered later.
 */
export function useElementSize(): [(element: HTMLElement | null) => (() => void) | undefined, number, number] {
  const [size, setSize] = useState({ width: 0, height: 0 });

  const ref = useCallback((element: HTMLElement | null) => {
    if (element === null) {
      return undefined;
    }
    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        setSize({ width: Math.floor(entry.contentRect.width), height: Math.floor(entry.contentRect.height) });
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return [ref, size.width, size.height];
}
