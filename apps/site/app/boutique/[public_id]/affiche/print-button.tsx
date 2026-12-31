"use client";
// « Imprimer » opens the browser's own printing. The poster prints from the browser's menu as well, without a script.
export function PrintButton({ label }: { readonly label: string }) {
  return (
    <button
      type="button"
      className="primary-button"
      onClick={() => {
        window.print();
      }}
    >
      {label}
    </button>
  );
}
