# Stage 6, app lane: a sign-out made offline reaches the server

Branch `app/st6-sign-out-told`. No screen changes. It corrects a point noted in the app lane's reviews (T13).

## What was wrong

Signing out always clears the phone at once. When the phone is offline, the session's tokens wait in secure storage for the server to be told. They were tried again only when the app was next launched, and there's room for one session. So:

- an app that stayed open in the background told the server nothing once the network was back;
- someone who signed in again and signed out offline a second time took the first one's place: the server was never told of that one, whose session stayed open there until it ran out by itself;
- an answer about the first, arriving after a second sign-out, removed the second from the phone.

The phone kept nothing of those accounts. The server still counted the sessions as open.

## What happens now

- The server is told **at launch, once the phone is online again, when the app comes back in front, and at the next sign-in**, which is online by its nature and comes before any second sign-out (`src/session/SessionProvider.tsx`).
- One is told at a time, and what the server answers settles that session alone (`src/session/storage.ts` `settleRevocation`): one signed out meanwhile keeps its place and is told next.
- The session just opened is never touched: the server is asked with the earlier one's own tokens.

What's left: if every try fails, the one at the sign-in too, the next sign-out takes that place, and the first session stays open on the server until its tokens run out, unused. A list of sessions would close that too; it isn't worth its weight for so rare a case.

## Checks

`tests/routes.test.tsx`: offline, then online with the app still open, then in front again; a sign-in after a launch that couldn't tell; a second sign-out while the first is being told. Each fails on the code from before.

## Review

Two fresh reviews (28 December 2026), one of the whole and one of security alone: nothing that could touch the session just opened or another account's. Corrected: a try that failed once the phone was online waited for the next change of network, so the app coming back in front is a try too; a test didn't prove « one at a time », and a failure in it would have spread to others; what's left was said too lightly here, and three comments were out of date.
