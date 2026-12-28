// The simulated partner's own pages (B18; spec §11, §15; T13, T34, T35, T44; docs/plans/stage-6-partner-page.md): where a
// buyer pays for a place in a Plan d'offre on `dev`, or refuses, as they will on the contracted partner's. It stands for
// a page outside Mon Bro, so it isn't in our contract, asks nobody who they are, and reads and writes the partner's books
// alone (./simulated-partner.ts): whoever has its address may answer, once, before it ends. Our books hear of it by the
// partner's signed message or its record, as of any payment, and nothing here confirms one (T34).
//
// It says « Simulation — aucun argent réel » first, whatever it shows. It names nobody and no shop, holds no script, and
// loads nothing.

import { createHash } from "node:crypto";
import { formatAmount, formatTime } from "@monbro/domain/format";
import type { FastifyInstance, FastifyReply } from "fastify";
import words from "../strings/buyer.simulation.json" with { type: "json" };
import { PAGE_PATH, type PageSeen, type SimulatedPages } from "./simulated-partner.ts";

/** Plain on purpose: it's a stand-in for another company's page, so it doesn't wear Mon Bro's brand. */
const STYLE = `
:root{color-scheme:light}
body{margin:0;background:#fff;color:#1a1a1a;font:1.125rem/1.5 system-ui,sans-serif}
main{max-width:30rem;margin:0 auto;padding:1.5rem 1rem}
h1{margin:0 0 1rem;padding:.75rem 1rem;border:2px solid #1a1a1a;font-size:1.25rem;line-height:1.3}
h2{margin:1.5rem 0 .5rem;font-size:1.25rem;line-height:1.3}
dl{margin:1.5rem 0}
dt{color:#4a4a4a;font-size:1rem}
dd{margin:0 0 1rem;font-weight:600;overflow-wrap:anywhere}
.sum{font-size:min(1.75rem,11vw);line-height:1.2;white-space:nowrap}
form{margin:0 0 1rem}
button,.act{box-sizing:border-box;display:block;width:100%;min-height:3rem;padding:.75rem 1rem;border:2px solid #1a1a1a;
border-radius:.25rem;background:#fff;color:#1a1a1a;font:inherit;font-weight:600;text-align:center;text-decoration:none;cursor:pointer}
.main{background:#1a1a1a;color:#fff}
button:focus-visible,.act:focus-visible{outline:3px solid #0b57d0;outline-offset:3px}
`;
const HEADERS = {
  "content-type": "text/html; charset=utf-8",
  // It runs nothing and loads nothing; its own style and its own two answers are all it may use.
  "content-security-policy": `default-src 'none'; style-src 'sha256-${createHash("sha256").update(STYLE).digest("base64")}'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
  // Its address is what lets someone answer: it goes to nobody else, and no search engine keeps it.
  "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex, nofollow",
  "x-content-type-options": "nosniff",
} as const;

const escaped = (text: string) => text.replace(/[&<>"']/gu, (sign) => `&#${String(sign.codePointAt(0))};`);

const html = (body: string) => `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaped(words.title)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>${escaped(words.title)}</h1>
${body}
</main>
</body>
</html>
`;

const said = (what: string, next: string) => `<h2>${escaped(what)}</h2>\n<p>${escaped(next)}</p>`;
const until = ({ endsAt }: PageSeen) => formatTime(new Date(Number(endsAt / 1000n)));

/** The page while nobody has answered: what's asked, and the three ways out of it. */
const asking = (page: PageSeen, address: string) => `<p>${escaped(words.about)}</p>
<dl>
<dt>${escaped(words.amount)}</dt><dd class="sum">${escaped(formatAmount(page.amount))}</dd>
<dt>${escaped(words.network)}</dt><dd>${escaped(page.network)}</dd>
<dt>${escaped(words.reference)}</dt><dd>${escaped(page.reference)}</dd>
</dl>
<p>${escaped(words.until.replace("{time}", until(page)))}</p>
<form method="post" action="${address}/payer"><button class="main">${escaped(words.pay)}</button></form>
<form method="post" action="${address}/refuser"><button>${escaped(words.refuse)}</button></form>
<p><a class="act" href="${address}/plus-tard">${escaped(words.later)}</a></p>`;

/** The page once it's over, whichever way. */
const ended = (state: Exclude<PageSeen["state"], "open">) => said(words[state], words[`${state}_next`]);

/** Whoever closed it without an answer: nothing was done, and they may still answer. */
const left = (page: PageSeen, address: string) => `${said(words.left, words.left_next.replace("{time}", until(page)))}
<p><a class="act" href="${address}">${escaped(words.back)}</a></p>`;

const TOKEN = /^[A-Za-z0-9_-]{43}$/u;

/**
 * Serves them on `served`, which hands bodies over unread: a form sends an empty one. An answer sends the browser back to
 * the page, so reading it again answers nothing again.
 */
export function servePages(served: FastifyInstance, pages: SimulatedPages): void {
  const show = (reply: FastifyReply, page: PageSeen | null, body: (page: PageSeen) => string) =>
    reply
      .headers(HEADERS)
      .code(page === null ? 404 : 200)
      .send(html(page === null ? said(words.missing, words.missing_next) : body(page)));
  const whole = (page: PageSeen, address: string) =>
    page.state === "open" ? asking(page, address) : ended(page.state);
  type Named = { Params: { token: string } };
  const at = `${PAGE_PATH}/:token`;

  served.get<Named>(at, async ({ params: { token } }, reply) =>
    show(reply, TOKEN.test(token) ? await pages.open(token) : null, (page) => whole(page, `${PAGE_PATH}/${token}`)),
  );
  served.get<Named>(`${at}/plus-tard`, async ({ params: { token } }, reply) =>
    show(reply, TOKEN.test(token) ? await pages.open(token) : null, (page) =>
      page.state === "open" ? left(page, `${PAGE_PATH}/${token}`) : ended(page.state),
    ),
  );
  for (const [way, answer] of [
    ["payer", "paid"],
    ["refuser", "refused"],
  ] as const) {
    served.post<Named>(`${at}/${way}`, async ({ params: { token } }, reply) => {
      const page = TOKEN.test(token) ? await pages.decide(token, answer) : null;
      if (page === null) return show(reply, null, () => "");
      return reply.headers(HEADERS).redirect(`${PAGE_PATH}/${token}`, 303);
    });
  }
}
