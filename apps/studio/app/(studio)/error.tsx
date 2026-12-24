"use client";
// A signed-in page that couldn't be shown, its frame kept (../broken.tsx).
import { Broken } from "../broken.tsx";

export default function PageError({ retry }: { readonly retry: () => void }) {
  return (
    <div className="edit-form">
      <Broken retry={retry} />
    </div>
  );
}
