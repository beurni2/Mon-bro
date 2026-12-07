"use client";
// The rail below 960 points: a bar with the wordmark and "Menu", which shows or hides the rail's
// destinations (handoff 0's "13b / Studio · 390" sheet). From 960 points the bar is hidden and the
// rail always shows (globals.css). Escape closes the menu and gives focus back to its button.
import { useRef, useState, type ReactNode } from "react";

export function NarrowMenu({
  brand,
  label,
  children,
}: {
  readonly brand: ReactNode;
  readonly label: string;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <div className="topbar">
        {brand}
        <button
          ref={button}
          type="button"
          className="menu-button"
          aria-expanded={open}
          aria-controls="studio-menu"
          onClick={() => {
            setOpen(!open);
          }}
        >
          {label}
        </button>
      </div>
      <div
        id="studio-menu"
        className="rail"
        data-open={open}
        onKeyDown={(event) => {
          if (event.key === "Escape" && open) {
            setOpen(false);
            button.current?.focus();
          }
        }}
      >
        {children}
      </div>
    </>
  );
}
