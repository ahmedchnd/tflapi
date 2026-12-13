"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";

/**
 * Text clamped to a few lines with a "See more" toggle, shown only when the text
 * actually overflows (measured, so it adapts to screen width).
 */
export function ExpandableText({ text, lines = 2, className = "" }: { text: string; lines?: 2 | 3; className?: string }) {
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    const check = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, open]);

  return (
    <div className={className}>
      <p ref={ref} id={id} className={`whitespace-pre-line ${open ? "" : lines === 2 ? "line-clamp-2" : "line-clamp-3"}`}>
        {text}
      </p>
      {(overflows || open) && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((o) => !o)}
          className="mt-0.5 min-h-8 text-sm font-semibold text-brand hover:underline"
        >
          {open ? "See less" : "See more"}
        </button>
      )}
    </div>
  );
}
