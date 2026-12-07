# Stage 0 · web · Studio's cookies sealed (`web/st0-studio-cookies`)

**Why now.** PR #8's privacy review found that Studio's sign-in step cookie holds the staff member's whole number in clear, and the answer was that sealing it needs a server-side key, "proposed before `dev`" (`docs/JOURNAL.md`, the 2026-12-07 13:45 UTC entry). Studio goes on `dev` with the api lane's slices 8b and 8c, so this lands first.

## What the cookies hold today

All four are `__Host-`, HttpOnly, Secure, SameSite=Strict, and last no longer than what they hold (`apps/studio/src/session.ts`):

| Cookie | Holds | Sealed after this PR |
|---|---|---|
| `__Host-mb_installation` | A random UUID, the browser's installation id (ADR-008) | No: an opaque id the API binds to, nothing personal |
| `__Host-mb_signin` | The SMS challenge's id, **the whole number**, its last two digits and its times | Yes |
| `__Host-mb_second_factor` | The second factor's step token, the number's last two digits, whether to enrol, its times | Yes |
| `__Host-mb_session` | **The API's access and refresh tokens** and their times | Yes |
| `mb_mock` | Tests only, in mock mode: the mock's fixture per operation | No |

HttpOnly keeps them from the page's JavaScript, but anyone who reads the browser's cookie store, a copy of a request, or a proxy's log reads the number and the API's tokens in clear, and the raw tokens work against the API directly, past Studio's own checks. Sealed, a stolen cookie is only good through Studio's server, and reveals nothing.

## The approach (ADR-033)

- `apps/studio/src/seal.ts`, Web Crypto only (no dependency; the same code runs in the proxy and in server actions):
    - **AES-256-GCM** with a fresh 12-byte nonce per value; `v1|<cookie name>` as additional data, so a value sealed for one cookie, or under another version, is refused in another.
    - The value: `v1.<nonce>.<ciphertext and tag>`, strict unpadded base64url, cookie-safe, at most 3,800 characters.
    - `unseal` answers `null` for anything it can't open (another key, a changed byte, another cookie's value, an old clear value), which every reader already treats as "no step" or "no session": the staff member signs in again. `proxy.ts` also expires a session cookie it can't open.
- **The key:** `MONBRO_STUDIO_COOKIE_KEY`, 32 random bytes in base64 or base64url (`openssl rand -base64 32`), a Fly secret on `monbro-studio-dev` (later `monbro-studio`). The founder adds it when slice 8b makes the app; the PR names it.
    - Against any real API it's required, whatever `NODE_ENV` says: without it, or with a key that isn't 32 bytes, Studio refuses to seal or open anything (a `ConfigError`, as `MONBRO_API_URL` does), and `instrumentation.ts` refuses to start the server.
    - Only when Studio shows the contract's fixtures (`src/config.ts` `showsFixtures`: mock mode against a local API, the smoke tests; or no API address outside production) does a fixed development key stand in. It's public, and refused as a configured key anywhere else.
    - Changing the key ends every Studio session and sign-in step: that is the rotation. After a leak, the API's Studio sessions need revoking too (ADR-033).
- `src/cookies.ts` seals on every write and unseals on every read; `proxy.ts` unseals the session and seals the refreshed one. The installation and mock cookies stay as they are.

(Updated after the review of `8ce99e0`: the development key's rule, the version in the additional data, strict base64url, the cap, the expired unopenable cookie and the startup check.)

## Tests first

- **Unit (`src/seal.test.ts`):** a value opens with its key and cookie name; another key, another cookie name, a changed byte, a cut value, a clear JSON value, `undefined` and `""` all answer `null`; two seals of the same value differ; the sealed value holds neither the number nor a token, only cookie-safe characters; the key: required in production, refused if not 32 bytes, the development key outside production and in mock mode only.
- **Smoke (Playwright, `e2e/`):** the planted sessions are sealed with the test key (`e2e/helpers.ts`); the refresh tests open the cookie to read the new token; the sign-in cookies after a code request hold neither the number nor its digits; a session sealed with another key, a session in clear, and the sign-in step's value copied into the session cookie each send the browser to `/connexion`.
- The states S01 already shoots don't change: the screenshots stay as they are.

## Risks

- A sealed session is about a third longer than the clear one; the largest stays far under a cookie's 4 KB.
- The proxy now does one AES-GCM open per request and one seal per refresh: microseconds.
