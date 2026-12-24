"use client";
// Over the sign-in, and over the frame of the signed-in pages when that's what failed (./broken.tsx).
import { Broken } from "./broken.tsx";
import { Wordmark } from "./wordmark.tsx";

export default function RootError({ retry }: { readonly retry: () => void }) {
  return (
    <main id="contenu" className="lost">
      <div className="card">
        <Wordmark />
        <Broken retry={retry} />
      </div>
    </main>
  );
}
