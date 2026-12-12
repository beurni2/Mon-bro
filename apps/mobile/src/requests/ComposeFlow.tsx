// B06's flow (docs/plans/stage-2-app-requests.md, part 4b; src/screens/Compose.tsx draws it): the
// entry the draft names, read again (its version, photo, category and values, T64, T71), then its
// category's schema; the buyer's fields, from the draft or new, kept in the draft on the phone half a
// second after each change and when leaving by either back (src/requests/draft.ts); the reference
// photo picked (src/pro/picked.ts), sent at once to the URL the server signs (`createMyUpload`,
// T14, T15) and kept in the draft by its upload's id once the server has it, its picked copy deleted
// then, after a refusal, a removal or leaving the screen. A photo that arrives once the buyer has
// left, or once the session changed, isn't kept: the draft kept on leaving stands, and the upload,
// unattached, lapses (FQ40). A draft's upload the server no longer has asks for the photo again; a
// guest adds none (an upload needs an account). The draft is also kept at once when the app goes to
// the background. Opened with `reprendre=1` (Home's search, part 4c), a composed draft shows "Reprends ta
// recherche" first (F07). "Continuer vers les zones" checks the fields, keeps the draft and opens
// B07's zones (part 4c, src/requests/PublishFlow.tsx); a guest signs in first, the draft marked to
// go into the account (spec §4, "Guest to account"; src/requests/draft.ts). Nothing here reaches a
// shop: the draft, the budget with it (T8), stays on this phone.
import { useQuery } from "@tanstack/react-query";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { categorySchemaQuery, composeEntryQuery } from "../api/requests.ts";
import { myUploadState, sendMyUpload, useProgress, type LocalFile } from "../api/uploads.ts";
import { failureOf } from "../prefs/save.ts";
import { forgetPicked, pickPhoto } from "../pro/picked.ts";
import { ComposeForm, ComposeResume, ComposeWaiting, type PhotoState } from "../screens/Compose.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { carryUntil, useFindDraft, type FindDraft } from "./draft.ts";
import { neededOf, openOf, problemsOf, termsFor, type Problem, type Terms } from "./terms.ts";

const HOME = "/accueil";
const SEARCH = "/trouve-moi-ca";
const ZONES = "/trouve-moi-ca/zones";
/** How long after the last change the draft is kept: one write per pause, not per key. */
export const SAVE_MS = 500;

/** A read that stopped: offline when the phone said so or the request couldn't leave it. */
const offline = (query: { error: unknown; fetchStatus: string }) =>
  query.fetchStatus === "paused" || (query.error !== null && failureOf(query.error).kind === "offline");

/** B06 · Étape 1, and Brouillon enregistré when opened to resume. */
export function ComposeScreen() {
  const router = useRouter();
  const send = useApi();
  const { session, cacheTag } = useSession();
  const { draft, keep, drop } = useFindDraft();
  const { reprendre } = useLocalSearchParams<{ reprendre?: string }>();
  const [resumed, setResumed] = useState(reprendre !== "1");
  const [edited, setEdited] = useState<Terms | null>(null);
  const [problems, setProblems] = useState<readonly Problem[]>([]);
  const [tried, setTried] = useState(false);
  // Each press of "Continuer vers les zones": the first refused field takes the focus each time.
  const [attempt, setAttempt] = useState(0);
  const [photo, setPhoto] = useState<PhotoState | null>(null);
  const [file, setFile] = useState<LocalFile | null>(null);
  const progressOf = useProgress();

  const chosen = draft?.chosen ?? null;
  // F07 first, when asked for and the draft has the composer's fields.
  const resuming = !resumed && Boolean(draft?.terms);
  const entry = useQuery({
    queryKey: keys.composeEntry(chosen?.id ?? ""),
    queryFn: composeEntryQuery(send, chosen?.id ?? ""),
    enabled: chosen !== null && !resuming,
  });
  const product = entry.data?.data;
  const schema = useQuery({
    queryKey: keys.categorySchema(product?.categoryId ?? ""),
    queryFn: categorySchemaQuery(send, product?.categoryId ?? ""),
    enabled: Boolean(product),
  });
  const open = product && schema.data ? openOf(product, schema.data.data) : [];
  const needed = product ? neededOf(product) : [];
  const terms = product
    ? edited?.entryId === product.id
      ? edited
      : termsFor(product, draft?.terms, schema.data ? open : undefined)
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
  const latest = useRef({ keep, tag: cacheTag, file, mounted: true });
  useEffect(() => {
    latest.current.keep = keep;
    latest.current.tag = cacheTag;
    latest.current.file = file;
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
    const at = latest.current;
    return () => {
      state.remove();
      at.mounted = false;
      flushing.current();
      // The picked copy goes with the screen: never left in the cache (T14).
      forgetPicked(at.file);
    };
  }, []);
  const save = (next: Terms, now = false) => {
    if (!chosen || !product) return;
    const held = saving.current;
    held.draft = {
      words: draft?.words ?? "",
      chosen: { kind: product.kind, id: product.id, title: product.title, version: product.version },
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
    else router.dismissTo(HOME);
  };
  const changeProduct = () => {
    router.dismissTo(SEARCH);
  };

  if (draft === null || (draft && !draft.chosen)) return <Redirect href={SEARCH} />;
  if (draft && chosen && resuming && draft.terms)
    return (
      <ComposeResume
        onBack={back}
        chosen={chosen}
        terms={draft.terms}
        keptAt={draft.keptAt}
        now={new Date().toISOString()}
        onContinue={() => {
          setResumed(true);
        }}
        onDelete={() => {
          void drop()
            .catch(() => undefined)
            .then(() => {
              router.replace(SEARCH);
            });
        }}
      />
    );
  if (!terms || !product || !schema.data) {
    const gone = entry.data?.data === null;
    const stoppedRead = (query: typeof entry | typeof schema) =>
      query.error !== null && query.fetchStatus !== "fetching";
    const stopped = gone
      ? { kind: "gone" as const }
      : offline(entry) || (product && offline(schema))
        ? { kind: "offline" as const }
        : stoppedRead(entry) || (product && stoppedRead(schema))
          ? { kind: "failed" as const }
          : { kind: "loading" as const };
    return (
      <ComposeWaiting
        onBack={back}
        stopped={stopped}
        onRetry={() => {
          void (product ? schema.refetch() : entry.refetch());
        }}
        onChangeProduct={changeProduct}
      />
    );
  }

  const shownPhoto: PhotoState = !signedIn
    ? { kind: "guest" }
    : (photo ??
      (terms.photoId === null ? { kind: "none" } : kept.data === "gone" ? { kind: "gone" } : { kind: "sent" }));

  const sendPhoto = async (picked: LocalFile) => {
    setPhoto({ kind: "sending" });
    const tag = latest.current.tag;
    try {
      const sent = await sendMyUpload(send, picked, progressOf(picked.key));
      // Left, or another session: nothing of this screen is kept any more.
      if (!latest.current.mounted || latest.current.tag !== tag) {
        forgetPicked(picked);
        return;
      }
      if (sent.kind === "ready") {
        forgetPicked(picked);
        setFile(null);
        setPhoto({ kind: "sent" });
        const now = termsNow.current ?? terms;
        changing.current({ ...now, photoId: sent.uploadId }, true);
      } else if (sent.kind === "rejected") {
        forgetPicked(picked);
        setFile(null);
        setPhoto({ kind: "none", refusal: sent.reason ?? "unreadable" });
      } else if (sent.kind === "gone") {
        forgetPicked(picked);
        setFile(null);
        setPhoto({ kind: "gone" });
      } else {
        // Still being checked: the server has it; "Réessayer" only asks again, under the same key.
        setPhoto({ kind: "checking" });
      }
    } catch {
      // Any failure, the contract's or not: the copy is kept for "Renvoyer cette photo" (F10).
      if (latest.current.mounted) setPhoto({ kind: "failed" });
    }
  };

  return (
    <ComposeForm
      onBack={back}
      product={product}
      open={open}
      terms={terms}
      onTerms={change}
      needed={needed}
      problems={problems}
      attempt={attempt}
      photo={shownPhoto}
      onPhoto={(source) => {
        void pickPhoto(source).then((picked) => {
          if (picked.kind === "cancelled") return;
          if (picked.kind === "refused") {
            setPhoto({ kind: "none", refusal: picked.reason });
            return;
          }
          forgetPicked(file);
          setFile(picked.file);
          void sendPhoto(picked.file);
        });
      }}
      onRetryPhoto={() => {
        if (file) void sendPhoto(file);
      }}
      onRemovePhoto={() => {
        forgetPicked(file);
        setFile(null);
        setPhoto({ kind: "none" });
        change({ ...terms, photoId: null }, true);
      }}
      onChangeProduct={changeProduct}
      onNext={() => {
        const found = problemsOf(terms, open, needed);
        setTried(true);
        setProblems(found);
        setAttempt((was) => was + 1);
        if (found.length > 0) return;
        save(lapsed(terms), true);
        if (signedIn) {
          router.push(ZONES);
          return;
        }
        // A guest signs in first, and lands on the zones with the draft taken into the account.
        void keep({
          words: draft?.words ?? "",
          chosen: { kind: product.kind, id: product.id, title: product.title, version: product.version },
          keptAt: new Date().toISOString(),
          terms: lapsed(terms),
          carryUntil: carryUntil(),
        })
          .catch(() => undefined)
          .then(() => {
            router.push({ pathname: "/connexion", params: { next: ZONES } });
          });
      }}
    />
  );
}
