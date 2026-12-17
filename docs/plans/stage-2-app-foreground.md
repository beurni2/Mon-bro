# Stage 2, app lane: lists read again when the app comes back in front

Branch `app/st2-foreground-refetch`, from `main` at `38851f6` (the api lane's PR #187, after the app lane's PR #185 merged at 18:29 UTC on 17 December 2026 as `38492ea`).

## Why

Slice 7b's review (`docs/plans/stage-2-app-reservations.md`, "7b: what it leaves out, and why") found that nothing in the app tells TanStack Query when the phone brings the app back in front: React Native has no window focus, so TanStack's `focusManager` never changes and `refetchOnWindowFocus` never fires. A list left open overnight (Mes réservations, Accueil's pickup due today, Ventes' reservations, a request's offers) showed yesterday's copy until the person left the screen and came back, or the network dropped and returned. The time of the last refresh said so offline (T52), but online nothing did. One fix, for every query at once.

## Where it lives

- `apps/mobile/src/api/focus.ts` `watchFocus()`: React Native's `AppState` « change » events reach `focusManager.setEventListener`; « active » is in front, « background » and iOS's « inactive » (a call, the control centre) are away. An app whose code starts in the background (a notification woke it, once the store builds have notifications) counts as away until it comes in front, as `src/api/online.ts` `watchNetwork()` takes the network's first reading. Returns the function that stops, as `watchNetwork()` does.
- `apps/mobile/src/api/DataProvider.tsx`: starts it beside `watchNetwork()`.

## What it does, by TanStack Query's rules (v5)

- Back in front, each query that has an observer (a screen the app holds, the focused one or one kept in a tab or a stack), is enabled and is stale is read again: older than half a minute by `src/api/cache.ts`'s default; a query with `staleTime: 0` (B07's count, `previewIntent`) at every return; one with `staleTime: Infinity` never: the session's own notes kept as queries, which read nothing from the server (a reservation sent but not answered, the messages reported, the offer versions checked), and M11's catalog variant. The same set a reconnection reads (`refetchOnReconnect`).
- Away, nothing is read again: a thread's polling (`src/requests/ThreadFlow.tsx`, `refetchInterval`) pauses until the app is back, and a retry in progress waits for the return. A first read still goes out (TanStack's `canStart` doesn't ask about focus): a screen opened as the app leaves still gets its answer.
- While a retry waits for the return, screens that take a paused read for no connection (`fetchStatus === "paused"`, as Mes réservations, Ventes and B07 do) show their offline panel for that moment: only during iOS's « inactive » (the control centre over the app) or under an Android permission dialog, only with a read that failed and is being tried again, and gone at the return. Kept.
- Commands are untouched: mutations don't refetch on focus.
- The Lab keeps its own client with `refetchOnWindowFocus: false` (`src/lab/LabData.tsx`): no state changes.

Two reads are counted by the server: B07's count (`previewIntent`, `staleTime: 0`: at each return while B07 is held; its limit of 60 in ten minutes is shared with publishing) and B05's counts (`POST /v1/catalog/counts`, `src/requests/FindFlow.tsx`, 60 in ten minutes: at each return past half a minute while B05 is held, under B06 and B07 too). A buyer would have to leave and come back dozens of times in ten minutes to feel either, a refused read writes nothing (`services/api/src/read-limits.ts`), and the counts they see are then today's. Kept.

## Tests first (`tests/foreground.test.tsx`)

AppState's listeners are held by the test, so it says what the phone did.
- Back in front after half a minute away, Mes réservations is read again; going away reads nothing.
- Back within half a minute, nothing is read again.
- Every query of the screen in front: Accueil's profile (`GET /v1/me`) and its pickups (`GET /v1/me/reservations`) both read again; iOS's « inactive » counts as away.
- A screen held behind the one in front: Mes réservations under B22 / Ma réservation, each read once.
- A conversation (B09): away for a minute, its half-minute read stops; back, it's read at once, then goes on.
- Started in the background, the app is away until it comes in front; `watchFocus()`'s stop removes its listener.

Each fails when its rule is taken out: without `watchFocus()` in `DataProvider`, the first, third, fourth and fifth; with « inactive » counted as in front, the third; without the first reading, the sixth.

## What it leaves out

- No screen, copy or Lab state changes; the `app` workflow's shots stay as they are.
- Screens that read again when shown anew (`useIsFocused` with `refetchQueries({ stale: true })`) keep doing so: a return to the app doesn't change which screen is shown, so the two never read twice.
- An older race, likelier now that reads go out on return: a command writes its answer into the cache (`setQueryData`) without cancelling a read in flight first, so a read sent just before the command could land after it and show the state from before. Not introduced here; a follow-up in its own branch, command by command.

## The review

A fresh subagent reviewed the change before its first commit: no must-fix. Fixed: the tests named "every query the app holds" checked only the screen in front (a test now holds one behind); the thread's polling paused while away was claimed but not tested (tested now); the plan named only `previewIntent` among the counted reads (B05's counts named) and said nothing is read away (a first read still goes out). Taken from its notes: the first reading of `AppState` (tested), the paused-retry moment above, a test that stops while away no longer leaves the next one away (`afterEach`), and the race above as a follow-up.
