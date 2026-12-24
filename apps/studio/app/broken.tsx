"use client";
// A page that couldn't be shown, in Studio's words rather than Next's own: a part of it that didn't
// arrive on a poor connection, or a fault. Its title takes the focus, which says it to a screen reader
// (T51); "Réessayer" asks for the page again.
import Link from "next/link";
import { useEffect, useRef } from "react";

import { t } from "../src/strings.ts";

export function Broken({ retry }: { readonly retry: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
  }, []);
  return (
    <>
      <h1 ref={title} tabIndex={-1}>
        {t("broken.title")}
      </h1>
      <p>{t("common.help")}</p>
      <div className="actions-row">
        <button type="button" className="primary" onClick={retry}>
          {t("common.retry")}
        </button>
        <Link className="secondary-button" href="/a-traiter" prefetch={false}>
          {t("notFound.back")}
        </Link>
      </div>
    </>
  );
}
