// B06's flow (docs/plans/stage-2-app-requests.md, part 4b; docs/plans/stage-6-app-listed-first.md;
// src/screens/Compose.tsx draws it): « Précise ta demande », opened from Trouve-moi ça's results by a buyer who wants to
// say more before their request goes, or whose product needs a detail. The product the draft names, read again (its
// version, photo, category and values, T64, T71) with its category's schema, or the buyer's own words, which ask nothing
// (src/requests/asked.ts); the buyer's fields, from the draft or new, kept in the draft on the phone half a
// second after each change and when leaving by either back (src/requests/draft.ts); the reference
// photo picked (src/pro/picked.ts), sent at once to the URL the server signs (`createMyUpload`,
// T14, T15) and kept in the draft by its upload's id once the server has it, its picked copy deleted
// then, after a refusal, a removal or leaving the screen. A photo that arrives once the buyer has
// left, or once the session changed, isn't kept: the draft kept on leaving stands, and the upload,
// unattached, lapses (FQ40). A draft's upload the server no longer has asks for the photo again; a
// guest adds none (an upload needs an account). The draft is also kept at once when the app goes to
// the background. « Choisir un modèle précis » opens the family's page over this one, the draft
// kept first. « Valider » checks the fields, keeps the draft and goes back to the results, which send. Nothing here
// reaches a shop: the draft, the price with it (T8), stays on this phone.
import { useQuery } from "@tanstack/react-query";
import { Redirect, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { myUploadState } from "../api/uploads.ts";
import { ComposeForm, ComposeWaiting, type PhotoState } from "../screens/Compose.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { useAsked } from "./asked.ts";
import { priceOf, useFindDraft, type Chosen, type FindDraft } from "./draft.ts";
import { useReferencePhoto } from "./photo.ts";
import { neededOf, openOf, problemsOf, termsFor, type Problem, type Terms } from "./terms.ts";

const SEARCH = "/trouve-moi-ca";
const FAMILY = "/trouve-moi-ca/famille";
const RESULTS = "/trouve-moi-ca/resultats";
/** How long after the last change the draft is kept: one write per pause, not per key. */
export const SAVE_MS = 500;

/** B06 · Précise ta demande. */
export function ComposeScreen() {
  const router = useRouter();
  const send = useApi();
  const { session, cacheTag } = useSession();
  const { draft, keep } = useFindDraft();
  const [edited, setEdited] = useState<Terms | null>(null);
  const [problems, setProblems] = useState<readonly Problem[]>([]);
  const [tried, setTried] = useState(false);
  // Each press of "Continuer": the first refused field takes the focus each time.
  const [attempt, setAttempt] = useState(0);
  // The photo: kept in the draft by its upload's id once the server has it (src/requests/photo.ts).
  const reference = useReferencePhoto();
  const photo = reference.photo;

  const chosen = draft?.chosen ?? null;
  const asked = useAsked(chosen);
  const { product, schema } = asked;
  const open = product && schema ? openOf(product, schema) : [];
  const needed = product ? neededOf(product) : [];
  const terms = product
    ? edited?.entryId === product.id
      ? edited
      : { ...termsFor(product, draft?.terms, schema ? open : undefined), budget: priceOf(draft) }
    : null;
  const signedIn = session.status === "signedIn";
  const kept = useQuery({
    queryKey: keys.myUpload(terms?.photoId ?? ""),
    queryFn: () => myUploadState(send, terms?.photoId ?? ""),
    enabled: signedIn && Boolean(terms?.photoId) && photo === null,
  });

  // The latest draft to keep, with the session it was typed in: kept at the end of a pause, when
  // the screen goes or the app leaves the foreground, unless the session changed meanwhile (a
  // sign-out deleted the draft with the account).
  const saving = useRef<{
    draft: FindDraft | null;
    tag: string | null;
    timer: ReturnType<typeof setTimeout> | null;
  }>({ draft: null, tag: null, timer: null });
  const latest = useRef({ keep, tag: cacheTag });
  useEffect(() => {
    latest.current.keep = keep;
    latest.current.tag = cacheTag;
  });
  const flush = () => {
    const held = saving.current;
    if (held.timer) clearTimeout(held.timer);
    held.timer = null;
    const kept = held.draft;
    held.draft = null;
    if (kept && held.tag !== null && held.tag === latest.current.tag)
      void latest.current.keep(kept).catch(() => undefined);
  };
  const flushing = useRef(flush);
  useEffect(() => {
    flushing.current = flush;
  });
  useEffect(() => {
    const state = AppState.addEventListener("change", (now) => {
      if (now !== "active") flushing.current();
    });
    return () => {
      state.remove();
      flushing.current();
    };
  }, []);
  /** The product as the draft names it: the buyer's own words with the category they chose to ask. */
  const named = (read: NonNullable<typeof product>): Chosen =>
    read.kind === "wanted" && chosen
      ? chosen
      : { kind: read.kind, id: read.id, title: read.title, version: read.version };
  const save = (next: Terms, now = false) => {
    if (!chosen) return;
    if (!product) {
      // A photo the server has while the model just chosen is still being read: kept with its draft.
      if (draft?.terms)
        void keep({ ...draft, terms: { ...draft.terms, photoId: next.photoId } }).catch(() => undefined);
      return;
    }
    const held = saving.current;
    held.draft = {
      words: draft?.words ?? "",
      chosen: named(product),
      keptAt: new Date().toISOString(),
      terms: next,
    };
    held.tag = latest.current.tag;
    if (held.timer) clearTimeout(held.timer);
    if (now) flush();
    else held.timer = setTimeout(flush, SAVE_MS);
  };
  // A photo the server no longer has isn't kept: the draft asks for it again.
  const lapsed = (next: Terms) =>
    kept.data === "gone" && photo === null && next.photoId === terms?.photoId ? { ...next, photoId: null } : next;
  // The terms as last changed, which a photo arriving later builds on (not the ones it left with).
  const termsNow = useRef<Terms | null>(terms);
  useEffect(() => {
    termsNow.current = terms;
  });
  const change = (given: Terms, now = false) => {
    const was = termsNow.current;
    const next = lapsed(given);
    const typed = was && next.budget !== was.budget ? { ...next, budgetFor: next.quantity } : next;
    termsNow.current = typed;
    setEdited(typed);
    if (tried) setProblems(problemsOf(typed, open, needed));
    save(typed, now);
  };
  const changing = useRef(change);
  useEffect(() => {
    changing.current = change;
  });

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.dismissTo(RESULTS);
  };
  const changeProduct = () => {
    router.dismissTo(SEARCH);
  };

  if (draft === null || (draft && !draft.chosen)) return <Redirect href={SEARCH} />;
  if (!terms || !product || !schema)
    return (
      <ComposeWaiting
        onBack={back}
        stopped={asked.stopped ?? { kind: "loading" }}
        onRetry={asked.retry}
        onChangeProduct={changeProduct}
      />
    );

  // The photo the server has, kept in the draft over the terms as last changed (not as they were
  // when it left).
  const photoReady = (uploadId: string) => {
    const now = termsNow.current ?? terms;
    changing.current({ ...now, photoId: uploadId }, true);
  };
  const shownPhoto: PhotoState = !signedIn
    ? { kind: "guest" }
    : (photo ??
      (terms.photoId === null ? { kind: "none" } : kept.data === "gone" ? { kind: "gone" } : { kind: "sent" }));

  return (
    <ComposeForm
      onBack={back}
      precise
      product={product}
      open={open}
      terms={terms}
      onTerms={change}
      needed={needed}
      problems={problems}
      attempt={attempt}
      photo={shownPhoto}
      onPhoto={(source) => {
        reference.pick(source, photoReady);
      }}
      onRetryPhoto={() => {
        reference.retry(photoReady);
      }}
      onRemovePhoto={() => {
        reference.remove();
        change({ ...terms, photoId: null }, true);
      }}
      onChangeProduct={changeProduct}
      onChooseModel={() => {
        // What was typed is kept first: a save still waiting would put this product back over the
        // model chosen there.
        flush();
        router.push({ pathname: FAMILY, params: { id: product.id } });
      }}
      onNext={() => {
        const found = problemsOf(terms, open, needed);
        setTried(true);
        setProblems(found);
        setAttempt((was) => was + 1);
        if (found.length > 0) return;
        save(lapsed(terms), true);
        router.dismissTo(RESULTS);
      }}
    />
  );
}
