// « Envoyer ma demande » (src/requests/ListedFlow.tsx; docs/plans/stage-6-app-listed-first.md; first written for B07,
// docs/plans/stage-2-app-requests.md, part 4c): the request sent under one key across its retries (T54), kept with the
// draft before it's sent, with what it sends, so a try after leaving the page or restarting the app sends that again,
// whatever the search or the catalog says since, until the buyer asks for something else. A request made clears the draft and opens « Demande envoyée » over Recherches; a refusal on its merits sends
// nothing and keeps the draft; a try whose answer never came says it may have gone, and still does after a refusal that
// judged nothing (too many tries, an ended session). And how many shops it would reach now (`previewIntent`; T65, T73).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIsFocused, useNavigationContainerRef, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keepsKey, newCommand } from "../api/commands.ts";
import { previewQuery, publishIntent } from "../api/intents.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { FailureError, retryable, type Fetched } from "../api/query.ts";
import type { IntentBody, IntentCreateBody, IntentPreviewRequestBody } from "../api/shapes.ts";
import { failureOf } from "../prefs/save.ts";
import type { Count, PublishStopped } from "../screens/Publish.tsx";
import { secondsLeft } from "../signin/clock.ts";
import { useWaitDown } from "../ui/useWaitDown.ts";
import { offline } from "./asked.ts";
import { bodyMark, requestMark, useFindDraft, type Pending } from "./draft.ts";

const NOTHING: IntentPreviewRequestBody = { requirements: [], condition: "new", quantity: 1 };

export type Reach = {
  count: Count;
  /** The category whose shops could be asked, when none has the product (ADR-094). */
  category: { id: string; name: string; eligible: number } | null;
  retry: () => void;
};

/** Whether a read was refused until a time the server gave. */
const waitsFor = (error: unknown) => {
  const failure = error ? failureOf(error) : null;
  return failure?.kind === "rateLimited" && Boolean(failure.waitSeconds);
};

/** How many shops these terms reach now, read again when they change; null: nothing to count yet, or a guest. Read while
 * `on` alone: from under another page, each figure typed there would ask again, under the limit sending shares. */
export function useReach(body: IntentPreviewRequestBody | null, on: boolean): Reach {
  const send = useApi();
  const counted = body !== null;
  const preview = useQuery({
    queryKey: keys.intentPreview(JSON.stringify(body)),
    queryFn: previewQuery(send, body ?? NOTHING),
    // Refused for too many reads, it waits for the server's time, whichever page the buyer comes back from.
    enabled: ({ state }) => counted && on && !waitsFor(state.error),
    staleTime: 0,
  });
  const refused = preview.error ? failureOf(preview.error) : null;
  const limited = refused?.kind === "rateLimited" ? refused : null;
  // Read again once the server's wait ends, while this screen is shown and no read is under way,
  // and only then; with no wait given, with the next change of terms or zones, or the next visit.
  // Meanwhile the wait counts down on the screen (handoff 4's part 3, F20), ticking only while it
  // runs.
  const focused = useIsFocused();
  const waiting = counted && preview.fetchStatus === "idle" && limited?.waitSeconds;
  const waitMs = waiting ? waiting * 1000 : 0;
  const waitEnds = waiting ? preview.errorUpdatedAt + waitMs : null;
  const readAgain = preview.refetch;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (waitEnds === null || !focused) return;
    const timer = setTimeout(
      () => {
        void readAgain();
      },
      // Never more than the server's wait, though the phone's clock was set back since.
      Math.max(0, Math.min(waitMs, waitEnds - Date.now())),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [waitEnds, waitMs, focused, readAgain]);
  // The wait shows only while no count does: an earlier answer for the same terms stays shown.
  const counting = waitEnds !== null && focused && !preview.data;
  useEffect(() => {
    if (!counting) return;
    const tick = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(tick);
    };
  }, [counting]);
  const count: Count = preview.data
    ? { kind: "read", eligible: preview.data.data.eligible_branches }
    : offline(preview)
      ? { kind: "offline" }
      : preview.error && preview.fetchStatus !== "fetching"
        ? // A zone added that closed since: the buyer takes it off (B07), and the count reads again.
          refused?.kind === "rule" && refused.code === "ZONE_NOT_ACTIVE"
          ? { kind: "zoneClosed" }
          : // Too many reads (previewIntent shares a limit with publishing and edits, the api lane's
            // PR #148): the server's wait, then the count reads again on its own.
            limited
            ? {
                kind: "rateLimited",
                // The phone's clock only counts down: never more than the server's wait.
                wait:
                  waitEnds === null || limited.waitSeconds === null
                    ? limited.waitSeconds
                    : Math.min(limited.waitSeconds, secondsLeft(waitEnds, now)),
              }
            : { kind: "failed" }
        : { kind: "loading" };
  const reached = preview.data?.data;
  return {
    count,
    category: reached?.category
      ? { id: reached.category.id, name: reached.category.name, eligible: reached.category.eligible_branches }
      : null,
    retry: () => void preview.refetch(),
  };
}

/** What a try with no answer sent. */
export type Tried = { title: string; body: IntentCreateBody };

export type Publishing = {
  busy: boolean;
  stopped: PublishStopped | null;
  /** The try that got no answer, while the draft still asks for the same: it may have gone, so the page finishes it before
   * anything else (T54). Said again on a page opened after a restart. */
  tried: Tried | null;
  /** Sends that try again, as it went, under its key. */
  again: () => void;
  /** Lets go of what stopped the last press, but for a wait: the request changed. */
  settle: () => void;
  /** `title`: the product's name, which the body says by its id alone. */
  publish: (body: IntentCreateBody, title: string) => Promise<void>;
};

const triedOf = (pending: Pending | null | undefined, mark: string | null): Tried | null => {
  const sent = pending?.sent;
  return sent && sent.of === mark ? { title: sent.title, body: JSON.parse(sent.request) as IntentCreateBody } : null;
};

/** `gone`: its product is no longer what the draft named, to be read again. */
export function usePublish(gone: () => void): Publishing {
  const router = useRouter();
  // The page on the screen when an answer comes, by its route's name: this one may be closed by then.
  const pages: { getCurrentRoute: () => { name: string } | undefined } = useNavigationContainerRef();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const { draft, keep, now, drop } = useFindDraft();
  // The publish under way, if any: a second press while it's out sends nothing.
  const sending = useRef(false);
  // A try with no answer, for when the phone couldn't keep it with the draft; and the same for the page to draw.
  const held = useRef<Pending | null>(null);
  const [unkept, setUnkept] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  // The send under way is that try's again: the page stays on it.
  const [finishing, setFinishing] = useState(false);
  const [stopped, setStopped] = useState<PublishStopped | null>(null);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  // Trop d'essais counts the server's wait down (handoff 4's part 3, F24); « Envoyer ma demande » waits for its end and
  // then sends only when pressed. Then the panel goes: nothing was sent; or, after a try with no answer, that try may
  // have gone, and the page says so with « Réessayer » (F23), under the same key.
  const tooMany = stopped?.kind === "rateLimited" && stopped.wait != null ? stopped : null;
  const waitLeft = useWaitDown(tooMany, (ended) => {
    setStopped(ended.held ? { kind: "lost" } : null);
  });

  // The pending publish of the draft as last kept, or held here when the phone couldn't keep it.
  const pendingNow = () => now()?.pending ?? held.current;
  const hold = async (pending: Pending | null) => {
    held.current = pending;
    setUnkept(pending);
    const kept = now();
    if (kept) await keep({ ...kept, pending: pending ?? undefined }).catch(() => undefined);
  };

  const publish = async (body: IntentCreateBody, title: string) => {
    if (sending.current) return;
    const request = JSON.stringify(body);
    const mark = bodyMark(request);
    const pending = pendingNow();
    // The same request as a try that got no answer: the key it went with (T54), and an answer to it
    // may be the request that try made ("Envoi en double").
    const again = pending?.body === mark ? pending : null;
    if (!online) {
      // Nothing goes; whether an earlier try went is still unknown.
      setStopped({ kind: again ? "lost" : "offline" });
      return;
    }
    sending.current = true;
    setBusy(true);
    setStopped(null);
    const key = again?.key ?? newCommand().key;
    // Kept with the draft before it goes: a try after leaving the page or a restart sends the same key.
    const from = now();
    if (!again) await hold({ key, body: mark, ...(from ? { sent: { request, title, of: requestMark(from) } } : {}) });
    const sentAs = now()?.keptAt;
    // The photo's upload lapsed: it's read again, to ask for the photo as it stands.
    const photoLapsed = () => {
      setStopped({ kind: "photoLapsed" });
      void client.invalidateQueries({ queryKey: keys.myUpload(body.photo_upload_ids?.[0] ?? "") });
    };
    let answer: Fetched<IntentBody>;
    try {
      answer = await publishIntent(send, key, body);
    } catch (error) {
      sending.current = false;
      if (mounted.current) setBusy(false);
      // No answer, or one that says nothing of what was done: the key stays for the next try.
      if (retryable(error)) {
        setStopped({ kind: "lost" });
        return;
      }
      const failure = error instanceof FailureError ? error.failure : null;
      // A refusal that judged nothing (too many tries, an ended session): a try that followed one
      // with no answer keeps that key, which may have gone; another try gives back what was
      // held before it (nothing, or a try of other terms), since its own key did nothing.
      if (keepsKey(error)) {
        if (!again) await hold(pending);
        if (failure?.kind === "rateLimited")
          setStopped({ kind: "rateLimited", wait: failure.waitSeconds, held: again !== null });
        else setStopped({ kind: again ? "lost" : "failed" });
        return;
      }
      // An answer on its merits: nothing was sent, and the next try is a new command.
      await hold(null);
      if (failure?.kind === "intentLimit") {
        // As many as one may send in a day, or keep open (FQ173): the draft stays for when there's room again.
        setStopped(
          failure.waitSeconds === null ? { kind: "openLimit" } : { kind: "dayLimit", wait: failure.waitSeconds },
        );
      } else if (failure?.kind === "rule" && failure.code === "NO_ELIGIBLE_BRANCH") {
        // The shops it would have reached are counted again: the page says who may be asked now, and only a new press on
        // « Envoyer ma demande », under those words, asks them (T65).
        setStopped({ kind: "none" });
        void client.invalidateQueries({ queryKey: ["intent-preview"] });
      } else if (failure?.kind === "rule" && failure.code === "ZONE_NOT_ACTIVE") setStopped({ kind: "zoneClosed" });
      else if (failure?.kind === "rule" && failure.code === "MEDIA_NOT_READY") photoLapsed();
      // A photo the buyer may no longer attach (its upload lapsed): NOT_FOUND naming it (the api
      // lane's PR #148), where any other NOT_FOUND is the product's.
      else if (failure?.kind === "missing" && failure.param === "photo_upload_ids") photoLapsed();
      // A session that isn't the buyer's (another account's, on this phone before): the draft goes on
      // without it, and the next try is a new body (the contract's IntentCreate.guidance_id).
      else if (failure?.kind === "missing" && failure.param === "guidance_id") {
        const kept = now();
        if (kept) await keep({ ...kept, guidance: undefined }).catch(() => undefined);
        setStopped({ kind: "failed" });
      } else if (
        failure?.kind === "missing" ||
        (failure?.kind === "invalid" && ["version", "category_id"].includes(failure.param ?? ""))
      ) {
        // The catalog moved on (T64): what the request names is read again before it's sent.
        setStopped({ kind: "productMoved" });
        gone();
      } else setStopped({ kind: "failed" });
      return;
    }
    held.current = null;
    const twice = again !== null;
    const intent = answer.data;
    client.setQueryData(keys.intent(intent.id), { data: intent, at: answer.at });
    void client.invalidateQueries({ queryKey: keys.myIntents() });
    // The draft goes with it, unless it changed since it was sent.
    const done = () => {
      if (now()?.keptAt === sentAs) void drop().catch(() => undefined);
    };
    // Left meanwhile: the request shows in Recherches, and nothing opens over what the buyer is doing. One
    // step on in the same search, they're told; on the search's own first page, where another may be
    // starting, they aren't, and the draft it shows stays.
    if (!mounted.current) {
      const page = pages.getCurrentRoute()?.name ?? "";
      if (page === "trouve-moi-ca/index") return;
      if (!page.startsWith("trouve-moi-ca/")) {
        done();
        return;
      }
    }
    // Recherches under « Demande envoyée »: its back returns there (F19). The draft goes once the search's
    // pages are gone, this one too when it's the only one, so none of them reads a draft that isn't
    // there any more.
    if (router.canDismiss()) {
      router.dismissAll();
      router.navigate("/recherches");
    } else router.replace("/recherches");
    router.push({
      pathname: "/trouve-moi-ca/publiee",
      params: { id: intent.id, ...(twice ? { envoi: "double" } : {}) },
    });
    done();
    sending.current = false;
    if (mounted.current) setBusy(false);
  };

  const tried = busy && !finishing ? null : triedOf(draft?.pending ?? unkept, draft ? requestMark(draft) : null);
  const told = tooMany && waitLeft !== null ? { ...tooMany, wait: waitLeft } : stopped;
  return {
    busy,
    // Opened on a try that never got its answer, the page says so before anything is pressed.
    stopped: told ?? (tried && !busy ? { kind: "lost" } : null),
    tried,
    again: () => {
      if (!tried) return;
      setFinishing(true);
      void publish(tried.body, tried.title).finally(() => {
        if (mounted.current) setFinishing(false);
      });
    },
    settle: () => {
      if (stopped?.kind !== "rateLimited") setStopped(null);
    },
    publish,
  };
}
