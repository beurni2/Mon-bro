// What's new on a request, in its card's words (B08 / Nouvelle offre;
// docs/plans/stage-2-app-request-news.md §1): the offers never seen, those their shop changed since, the
// shops' messages; the branch when one sent them all.
import type { RequestNews } from "../api/news.ts";
import { tb } from "../copy/index.ts";
import type { IconName } from "../ui/Icon.tsx";
import { countText } from "./terms.ts";

export type NewsRow = {
  icon: Extract<IconName, "tag" | "message">;
  words: string;
  branch: string | null;
  /** The row as a screen reader hears it. */
  spoken: string;
};

const row = (icon: NewsRow["icon"], words: string, branch: { name: string; zone: string } | null): NewsRow => ({
  icon,
  words,
  branch: branch && tb("thread.branch", { branch: branch.name, zone: branch.zone }),
  spoken: branch ? tb("mine.news.spoken", { news: words, branch: branch.name, zone: branch.zone }) : words,
});

const counted = (key: "offers" | "revised" | "messages", count: number) =>
  count === 1 ? tb(`mine.news.${key}One`) : tb(`mine.news.${key}`, { count: countText(count) });

export function newsRows({ offers, messages }: RequestNews): NewsRow[] {
  const rows: NewsRow[] = [];
  if (offers) {
    const never = offers.count - offers.revised;
    const words = [
      ...(never > 0 ? [counted("offers", never)] : []),
      ...(offers.revised > 0 ? [counted("revised", offers.revised)] : []),
    ].join(", ");
    rows.push(row("tag", words, offers.branch));
  }
  if (messages) rows.push(row("message", counted("messages", messages.count), messages.branch));
  return rows;
}
