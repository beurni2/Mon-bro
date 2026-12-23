"use client";
// The menu below 768 points (studio §4.3): "Menu" in the header opens the areas over the page, as a
// modal drawer. The browser's own dialog keeps the focus inside it, closes on Escape and gives the
// focus back to "Menu". Following a link, pressing beside the drawer or widening the window closes
// it too: the menu then shows on its own, and a hidden modal would leave the page unusable.
import { useEffect, useRef, type ReactNode } from "react";

/** Where the menu always shows (../frame.css). */
const WIDE = "(min-width: 768px)";

export function Drawer({
  label,
  close,
  children,
}: {
  readonly label: string;
  readonly close: string;
  readonly children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const wide = window.matchMedia(WIDE);
    const widened = () => {
      if (wide.matches) dialog.current?.close();
    };
    wide.addEventListener("change", widened);
    return () => {
      wide.removeEventListener("change", widened);
    };
  }, []);
  return (
    <>
      <button
        type="button"
        className="secondary-button drawer-open"
        aria-haspopup="dialog"
        onClick={() => {
          dialog.current?.showModal();
        }}
      >
        {label}
      </button>
      <dialog
        ref={dialog}
        className="drawer"
        aria-label={label}
        onClick={(event) => {
          const pressed = event.target;
          const beside = pressed === dialog.current;
          const followed = pressed instanceof Element && pressed.closest("a") !== null;
          if (beside || followed) dialog.current?.close();
        }}
      >
        <div className="drawer-body">
          <button
            type="button"
            className="text-button drawer-close"
            onClick={() => {
              dialog.current?.close();
            }}
          >
            {close}
          </button>
          {children}
        </div>
      </dialog>
    </>
  );
}
