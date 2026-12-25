"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { CloseIcon } from "./icons";

export function Dialog({
  open, onClose, title, width, children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  width?: number;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-label={title}
      style={width ? ({ "--dialog-width": `${width}px` } as React.CSSProperties) : undefined}
      onClose={onClose}
      onPointerDown={(event) => {
        // A press on the dark area around it, not one that began inside.
        if (event.target === ref.current) onClose();
      }}
    >
      {open && (
        <>
          <header>
            <h2>{title}</h2>
            <button type="button" className="close" aria-label="Close" onClick={onClose}>
              <CloseIcon />
            </button>
          </header>
          <div className="dialog-body">{children}</div>
        </>
      )}
    </dialog>
  );
}
