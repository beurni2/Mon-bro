# Stage 4, app lane: a wait never grows when the phone's clock is corrected (T1)

Branch `app/st4-steady-waits`, written on 26 December 2026. A repair in the app alone, found while reading the waits again: no new screen, word or state.

**Sources:** T1 (the server's clock decides, never the phone's), T21, T54; B02's resend timer (« Renvoyer le code dans 00:42 », handoff 1's F07); « Trop d'essais » (handoff 4's parts 1, 3 and 6).

## What was wrong

The server gives a wait in seconds. The app counted it down on the phone's time of day. The network often corrects that time, sometimes just after the phone connects: set back by an hour while a wait of a minute runs, the wait showed an hour, and the button stayed grey.

It touched the code asked for at sign-in, « Trop d'essais » wherever it shows, the SMS code of a shop's payout account, the two counts that read themselves again once the server allows it (B05, B07), and the thirty seconds of a voice request.

## What changes

- **One stopwatch** (`apps/mobile/src/signin/clock.ts` `stopwatch`): milliseconds counted since the app opened, never backwards. Between two readings it adds what the time of day or the phone's steady clock counted, whichever is more: the steady clock ignores a correction, and the time of day goes on while the phone sleeps. Both ends of a wait are read on it. It starts at zero, so a wait that mixes it with `Date.now()` shows at once in a test.
- **One countdown** (`src/ui/useWaitDown.ts`): the guidance's, a suggestion's and a publication's waits each had a copy of it, and now use it.
- **What stays on the time of day:** « Dernier essai », an hour to read; and the verification kept on the phone for the next launch, where a stopwatch means nothing. When it's resumed, what passed since is taken off the stopwatch.
- **The two counts read again:** the time of the refusal is the query library's, on the time of day. The wait before the next read is never more than the server's.
- **Set forward,** the time of day ends a wait early, as before. The server still refuses what comes too soon, and its answer starts the wait again.

## What it doesn't change

- On an iPhone, a timer already set waits for the phone's time of day to reach its hour, so a wait on the screen when the clock is set back stands still until the screen is opened again (`docs/LIMITATIONS.md`, 26 December). Android's timers don't.
- A phone asleep at the moment its clock is set back loses that sleep: the wait is longer by as much, at most.

## Tests first

`tests/clock.test.ts` (set back, asleep, set forward), `tests/waits.test.tsx` (set back during a wait, and before it), `tests/signin.test.tsx` (the resend, too many tries, « Dernier essai », a verification resumed), `tests/payout-account.test.tsx`, `tests/find.test.tsx`, `tests/publish.test.tsx`, `tests/voice.test.tsx` and `tests/offer-words.test.ts`, each with the clock set back an hour.

`tests/counter.test.tsx` gives each command its own key: its « same key » checks passed with any key before (T54).

## Review

One fresh review of the first version, with twelve deliberate faults: one must-fix (« Dernier essai » would have shown an hour that hadn't come yet), fixed; seven faults no test caught, all of them two clocks mixed or a copy of the countdown, which the stopwatch's zero and the one countdown now answer; smaller points, all fixed but one: leaving and coming back to a count starts its wait again after such a correction, never past the server's own.
