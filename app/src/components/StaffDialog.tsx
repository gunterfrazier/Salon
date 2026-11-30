"use client";

import { useEffect, useId, useRef } from "react";

/** A staff form that becomes a bottom sheet on phones. */
export function StaffDialog({ title, label, onClose, children }: {
  title: string;
  label?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  function close() {
    ref.current?.close();
    onClose();
  }

  return (
    <dialog
      ref={ref}
      aria-label={label}
      aria-labelledby={label ? undefined : heading}
      className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[calc(100dvh-1rem)] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-2xl border border-line bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-foreground shadow-xl backdrop:bg-black/45 sm:inset-0 sm:m-auto sm:max-w-lg sm:rounded-2xl sm:p-5"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) close();
      }}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id={heading} className="min-w-0 break-words text-lg font-bold">{title}</h2>
        <button type="button" onClick={close} className="grid size-11 shrink-0 place-items-center rounded-lg text-xl" aria-label="Close">×</button>
      </div>
      {children}
    </dialog>
  );
}
