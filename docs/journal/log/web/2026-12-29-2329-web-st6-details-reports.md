#### 2026-12-29 23:29 UTC · web · web/st6-details-reports · PR none

**Did:** Two sentences of the decision on a shop's reported details say exactly what the server does. Hiding is for this product: the shop's other details there with the same words or recording go too, older or newer. And the check before confirming says that hiding also decides the open reports of the details that go with them; keeping decides these details' alone (`strings/studio.details.json`, `report-decision.tsx`).

**Why:** A third fresh read, against the server merged as PR #582. The form promised that no buyer reads the words any more, while the same words stay on the shop's other products and branches until they're reported there; and an administrator closed reports without being told.

**Verified:** `tsc`, eslint, prettier, the copy lint; `e2e/details.spec.ts` and `e2e/messages.spec.ts`, 19 tests, on the contract's mock. The read found every answer and refusal of the server's four operations read and worded, the recording's address allowed by Studio's content security policy, and its player gone before the address stops working.

**Not verified:** `ci`. A real recording, heard on `dev` once a shop can make one (the app's PR #580).

**Decisions and questions:** Not added: that the shop sees its details were taken off and can write others. The page's sentence stays short.

**Next:** `ci` green, its PR, the founder's approval.
