# Stage 4: a phone whose renewal was lost isn't signed out

`claude/session-renewal`, on 28 December 2026: a repair of what's built. One migration; no route; the contract's words for `refreshSession` change, not its shape. Its sources: spec §32; T1, T13, T21, T52, T59; ADR-008, ADR-080; FQ147.

## 1. The rule

An access token lives 15 minutes, so nearly each opening of the app begins by renewing the session: the phone gives its refresh token, and the server answers another pair of tokens and never takes the first again. When that answer is lost, on a weak connection or because the phone cut the request, the phone still has the first token alone. Until now it could ask again for 30 seconds; later, the server took it for a stolen token and ended the session. The person was signed out, with nothing to say why, and lost what the phone kept for them.

**The founder's answer (FQ147, 27 December 2026):** the same phone may renew again until its new key is used, and a stolen key is still caught when the real phone comes back.

| The first token is shown again, by the same installation | |
|---|---|
| **At most 30 seconds after the renewal** | The same pair, as before, used or not: Studio may ask for two pages at once |
| **Later, and nobody has used the pair that followed it** | Another pair. The one never had stops at once: its access token opens nothing, and its refresh token, if it ever comes, ends the session |
| **Later, and its access token was used** | The session ends (`refresh_reuse`) |
| **Its refresh token was renewed in its turn,** whenever | The session ends |
| **The first token's own 30 days are over,** or a Studio session's 12 hours | Refused |

Shown by another installation, any refresh token of the session ends it, as before.

**What keeps a copied key caught.** Two holders never keep the same working pair: past those 30 seconds, whoever comes second gets another, and the first one's stops. So once the phone is back, a copy opens nothing, and as soon as either side shows a key that was replaced or used, the session ends for both. What changes is that a copy of a key already renewed works for longer than 30 seconds, until the phone uses its new pair: at once when it had the answer, else when it comes back.

## 2. How

- **« Used » is kept** (`app.session_token.used_at`, migration `session_token_used`): when an access token first opens a request. `authenticate` writes it once for each token, so about once every 15 minutes a phone is in use. A token that's refused is never marked.
- **A renewal asked again** (`services/api/src/auth/sessions.ts`, `refreshSession`), under the session's lock, as before. Within 30 seconds the same pair is worked out again from the first token, the server's key and a random seed kept beside it, since the database holds only hashes.
- **Another pair** takes the place of the one never had: the first token gets a new seed, so only the last pair follows it; the access token that's replaced is deleted; the refresh token that's replaced counts as spent, so it's known if it comes.
- **A first use and a renewal at the same moment** go one after the other, on the access token's own row: either the token is used and the session ends, or it's replaced and that use is refused.
- **Tokens issued before the migration** count as used: nothing kept whether they were, so a renewal of before is as it was then, for its 30 seconds.
- **An older server** beside this one leaves the mark empty (T59). For the minutes of a deploy, a pair used only on the older one could be replaced; the phone, coming back, still ends the session.

## 3. What it doesn't change

- The app already asks once more at once, and keeps its first token when no answer comes. It needs nothing new: the next try now succeeds, whenever it is.
- Studio's own server renews for the browser, and uses the new pair at once for the page it answers (`apps/studio/proxy.ts`). When that page never reaches the browser, its next request more than 30 seconds later ends the session, as before, and the operator signs in again.
- Signing out, a recovery, or support ending an account's sessions: the session is over, and no token of it renews anything.
- A phone that has no connection for 30 days after its last renewal signs in again.

## 4. Tests first

- `tests/src/identity/sessions.test.ts`, "a phone that never had the answer to its renewal": another pair 30 seconds after, a minute, 15 minutes or days later, each time it asks, and after 29 lost answers; the pair replaced opens nothing, and ends the session if it's renewed; no pair is shared with whoever else has the key; a use by somebody else, or another installation, ends the session; two requests at once have one pair; a first use at the same moment; a signed-out session stays so. "two pages that renew one session at once"; "an access token's first use", kept once; a clock that steps back; Studio's 12 hours.
- `tests/src/db/upgrade.test.ts`: the tokens of before count as used.
- Sixteen deliberate breaks of the rule, one at a time: fourteen are noticed, and the two others only write the mark twice.
