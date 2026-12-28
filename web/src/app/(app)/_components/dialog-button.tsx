"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

type Props = {
  label: string;
  className: string;
  children: (close: () => void) => ReactNode;
};

/** A button that opens a window with the same title. Its content starts new each time. */
export function DialogButton({ label, className, children }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (!isOpen) {
      dialog.current?.close();
      return;
    }
    dialog.current?.showModal();
    dialog.current?.querySelector<HTMLElement>("input:not([type=hidden]), select")?.focus();
  }, [isOpen]);

  const close = () => setIsOpen(false);

  return (
    <>
      <button onClick={() => setIsOpen(true)} className={className}>
        {label}
      </button>
      <dialog
        ref={dialog}
        onClose={close}
        onClick={(event) => event.target === dialog.current && close()}
        aria-labelledby={titleId}
        className="m-auto max-h-[calc(100dvh-1.5rem)] w-[min(36rem,calc(100vw-1.5rem))] backdrop:bg-black/40"
      >
        {isOpen && (
          <div className="p-5 sm:p-8">
            <div className="mb-5 flex items-start justify-between gap-4">
              <h2 id={titleId} className="text-4xl leading-[1.05]">
                {label}
              </h2>
              <CloseButton onClick={close} />
            </div>
            {children(close)}
          </div>
        )}
      </dialog>
    </>
  );
}

export function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-label="Close this window"
      className="-mt-2 -mr-2 size-11 shrink-0 rounded-full text-2xl hover:bg-black/10"
    >
      ×
    </button>
  );
}
