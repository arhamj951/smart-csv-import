import { useLayoutEffect, useRef, useState } from 'react';
import { visibleRange } from '../lib/rows';

/** Draw only the rows in view. Rows have a fixed height, so the range is simple arithmetic on the scroll position. */
export function useWindow(count: number, rowHeight: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ row: 0, height: 600 });
  const measure = () => {
    const el = ref.current;
    if (!el) return;
    const row = Math.floor(el.scrollTop / rowHeight);
    setView((v) => (v.row === row && v.height === el.clientHeight ? v : { row, height: el.clientHeight }));
  };
  useLayoutEffect(() => {
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, []);
  const [from, to] = visibleRange(view.row * rowHeight, view.height, rowHeight, count);
  return { ref, onScroll: measure, from, to };
}
