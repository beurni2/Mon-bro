# Stage 4: a phone whose renewal was lost isn't signed out

`claude/session-renewal`, on 28 December 2026: a repair of what's built. One migration; no route; the contract's words for `refreshSession` change, not its shape. Its sources: spec §32; T1, T13, T21, T52, T59; ADR-008, ADR-080; FQ147.

## 1. The rule

An access token lives 15 minutes, so nearly each opening of the app begins by renewing the session: the phone gives its refresh token, and the server answers another pair of tokens and never takes the first again. When that answer is lost, on a weak connection or because the phone cut the request, the phone still has the first token alone. Until now it could ask again for 30 seconds; later, the server took it for a stolen token and ended the session. The person was signed out, with nothing to say why, and lost what the phone kept for them.

**The founder's answer (FQ147, 27 December 2026):** the same phone may renew again until its new key is used, and a stolen key is still caught when the real phone comes back.

| The first token is shown again, by the same installation | |
|---|---|
| **Nobody has used the pair that followed it,** and its access token still works | The same pair |
| **Nobody has used it,** and its access token has ended | Another pair. The one never had works no more: its refresh token, if it ever comes, ends the session |
| **Its access token was used,** at most 30 seconds after the renewal | The same pair, as before: Studio may ask for two pages at once |
| **Its access token was used,** later than that; or its refresh token was, whenever | The session ends (`refresh_reuse`) |
| **The first token's own 30 days are over,** or a Studio session's 12 hours | Refused |

Shown by another installation, any refresh token of the session ends it, as before.

**What it costs in safety.** Somebody who copied both a phone's refresh token and its installation's id could renew in its place for 30 seconds after a renewal; they now can until the phone uses its new pair, which it does at once when it had the answer. When it hadn't, they can until the phone comes back. Either way one side then shows a pair the other has used, and the session ends for both.

## 2. How

- **« Used » is kept** (`app.session_token.used_at`, migration `session_token_used`): when an access token first opens a request. `authenticate` writes it once for each token, so about once every 15 minutes a phone is in use, and reads it in the question it already asks. A token that's refused is never marked.
- **A renewal asked again** (`services/api/src/auth/sessions.ts`, `refreshSession`), under the session's lock, as before. The same pair is worked out again from the first token, the server's key and a random seed kept beside it, since the database holds only hashes.
- **Another pair** takes the place of the one never had: the first token gets a new seed, so only the last pair follows it, and the refresh token that's replaced counts as spent.
- **Tokens issued before the migration** count as used: nothing kept whether they were, so a renewal of before is as it was then, for its 30 seconds.
- **An older server** beside this one leaves the mark empty (T59). For the minutes of a deploy, a pair used only on the older one could be given again; the phone, coming back, still ends the session.

## 3. What it doesn't change

- The app already asks once more at once, and keeps its first token when no answer comes. It needs nothing new: the next try now succeeds, whenever it is.
- Studio's own server renews for the browser, and uses the new pair at once for the page it answers (`apps/studio/proxy.ts`). When that page never reaches the browser, its next request more than 30 seconds later ends the session, as before, and the operator signs in again.
- Signing out, a recovery, or support ending an account's sessions: the session is over, and no token of it renews anything.
- A phone that has no connection for 30 days after its last renewal signs in again.

## 4. Tests first

- `tests/src/identity/sessions.test.ts`, "a phone that never had the answer to its renewal": the same pair for as long as it isn't used, another once its access token has ended, days later too, and after 29 lost answers; two requests at once have one pair; the pair never had ends the session, whoever shows it; so does a use by somebody else, or another installation; a signed-out session stays so. "two pages that renew one session at once"; "an access token's first use", kept once; Studio's 12 hours.
- `tests/src/db/upgrade.test.ts`: the tokens of before count as used.
- Twelve deliberate breaks of the rule, one at a time: ten are noticed, and the two others only write the mark twice.
