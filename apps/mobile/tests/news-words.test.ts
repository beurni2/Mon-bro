// The rows a request's card says what's new with (src/requests/newsWords.ts; B08 / Nouvelle offre,
// docs/plans/stage-2-app-request-news.md §1): how many offers never seen, how many changed since, how
// many messages, and the branch only when one sent them all.
import { newsRows } from "../src/requests/newsWords.ts";

const wend = { name: "Wend Électronique", zone: "Pissy" };
const awa = { name: "Maison Awa", zone: "Gounghin" };
const offers = (count: number, revised: number, branch: typeof wend | null = null) => ({
  offers: { count, revised, branch },
  messages: null,
});
const messages = (count: number, branch: typeof wend | null = null) => ({ offers: null, messages: { count, branch } });

test("each row says what's new, and its branch when one sent it all", () => {
  expect(newsRows(offers(1, 0, wend))).toEqual([
    {
      icon: "tag",
      words: "1 nouvelle offre",
      branch: "Wend Électronique · Pissy",
      spoken: "1 nouvelle offre, Wend Électronique, Pissy",
    },
  ]);
  expect(newsRows(offers(3, 0))).toEqual([
    { icon: "tag", words: "3 nouvelles offres", branch: null, spoken: "3 nouvelles offres" },
  ]);
  expect(newsRows(offers(1, 1, wend))).toEqual([
    {
      icon: "tag",
      words: "1 offre modifiée",
      branch: "Wend Électronique · Pissy",
      spoken: "1 offre modifiée, Wend Électronique, Pissy",
    },
  ]);
  expect(newsRows(offers(2, 2))).toEqual([
    { icon: "tag", words: "2 offres modifiées", branch: null, spoken: "2 offres modifiées" },
  ]);
  expect(newsRows(offers(3, 1))).toEqual([
    {
      icon: "tag",
      words: "2 nouvelles offres, 1 offre modifiée",
      branch: null,
      spoken: "2 nouvelles offres, 1 offre modifiée",
    },
  ]);
  expect(newsRows(messages(1, awa))).toEqual([
    {
      icon: "message",
      words: "1 nouveau message",
      branch: "Maison Awa · Gounghin",
      spoken: "1 nouveau message, Maison Awa, Gounghin",
    },
  ]);
  expect(newsRows(messages(4))).toEqual([
    { icon: "message", words: "4 nouveaux messages", branch: null, spoken: "4 nouveaux messages" },
  ]);
});

test("offers first, then messages; nothing new, no row", () => {
  expect(
    newsRows({ offers: { count: 1, revised: 0, branch: wend }, messages: { count: 2, branch: awa } }).map(
      (row) => row.words,
    ),
  ).toEqual(["1 nouvelle offre", "2 nouveaux messages"]);
  expect(newsRows({ offers: null, messages: null })).toEqual([]);
});
