"use client";

import { useEffect, useEffectEvent, useRef } from "react";

export function UndoAction({ message, onUndo, onExpire, pending }: {
  message: string; onUndo: () => void; onExpire: () => void; pending: boolean;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const expire = useEffectEvent(onExpire);
  useEffect(() => {
    if (pending) return;
    const element = button.current;
    const done = () => expire();
    const timer = setTimeout(() => {
      if (element && element === document.activeElement) element.addEventListener("blur", done, { once: true });
      else done();
    }, 10000);
    return () => { clearTimeout(timer); element?.removeEventListener("blur", done); };
  }, [pending]);
  return <span className="meta"> <span role="status">{message}</span>{" "}
    <button ref={button} type="button" className="text-btn" disabled={pending} onClick={onUndo}>Undo</button>
  </span>;
}
