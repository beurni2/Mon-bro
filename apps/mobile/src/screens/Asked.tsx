// « Demander le prix » for its buyer (Stage 3, slice 5; ux §08; spec §6; T2, T11; ai §8.2;
// docs/plans/stage-3-ask-price.md), as handoff 6 draws it, its differences in
// docs/design/handoff-6/check.md:
// - B11 / Aucun prix and B12 / Envoyée are the pack's own page (src/screens/Ask.tsx).
// - B12 / Réponse privée: each shop's answer in a block of its own, never a line of the comparison: whose,
//   how much, when it was given and until when it holds; « Réserver » where the server says one can be
//   reserved (slice 7; FQ111), with « Voir la boutique » under it.
// - B12 / Prix publié: the lowest price a shop published for everyone, under « Prix en boutique », and the
//   way to them all.
// - B08 / Prix demandés: one line a pack, the last asked first, and « Demander à nouveau » where nobody did.
// The flows (src/daily/AskFlow.tsx, src/daily/useAsk.ts) hold the state, src/daily/askWords.ts the words.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { AnswerView, AskedRowView, AskedView } from "../daily/askWords.ts";
import { Button } from "../ui/Button.tsx";
import { Link } from "../ui/Link.tsx";
import { RowLink } from "../ui/RowLink.tsx";
import { Screen } from "../ui/Screen.tsx";
import { hairline } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { NoticeLine, Sent, type AskAction } from "./Ask.tsx";
import { PackHead, Stale, Stopped, type DayStale, type DayStopped } from "./Daily.tsx";

/** One shop's private answer: a block, with its own title, unlike any line of the comparison (T11). */
function Answer({ answer, onShop, onReserve }: { answer: AnswerView } & Pick<AskedPageProps, "onShop" | "onReserve">) {
  const { publicId } = answer;
  return (
    <View style={styles.answer} testID={`answer-${answer.id}`}>
      <View style={styles.lines} accessible accessibilityLabel={answer.spoken} testID={`answer-${answer.id}-words`}>
        <Txt variant="section">{answer.title}</Txt>
        <Txt variant="sub">{answer.zone}</Txt>
        <Txt variant="amount">{answer.amount}</Txt>
        <Txt variant="sub">{answer.says}</Txt>
      </View>
      {answer.reservable ? (
        <Button
          label={tb("reserve.action")}
          spoken={tb("daily.reserveAt", { shop: answer.shop })}
          onPress={() => onReserve?.(answer.id)}
          disabled={onReserve === null}
          testID={`answer-reserve-${answer.id}`}
        />
      ) : null}
      {publicId === null ? null : answer.reservable ? (
        <Link
          label={tb("shop.open")}
          accessibilityLabel={tb("daily.shopOf", { shop: answer.shop })}
          onPress={() => {
            onShop(publicId);
          }}
          testID={`answer-shop-${answer.id}`}
        />
      ) : (
        <View style={styles.action}>
          <Button
            kind="secondary"
            label={tb("shop.open")}
            spoken={tb("daily.shopOf", { shop: answer.shop })}
            onPress={() => {
              onShop(publicId);
            }}
            testID={`answer-shop-${answer.id}`}
          />
        </View>
      )}
    </View>
  );
}

/** Where a request without an answer that holds stands. */
function Stands({ view, again }: { view: AskedView; again: AskAction }) {
  if (view.stands === "waiting" && view.until) return <Sent until={view.until} where={false} />;
  if (view.stands === "notFollowed")
    return (
      <Txt variant="strong" testID="asked-not-followed">
        {tb("ask.notFollowed")}
      </Txt>
    );
  if (view.stands !== "none" && view.stands !== "over") return null;
  return (
    <>
      <View style={styles.lines} testID={`asked-${view.stands}`}>
        <Txt variant="strong">{tb(view.stands === "none" ? "ask.noneBody" : "ask.over")}</Txt>
      </View>
      <NoticeLine notice={again.notice} />
      <Button
        label={tb("ask.again")}
        onPress={again.onAsk}
        busy={again.busy}
        disabled={again.offline || again.held}
        testID="asked-again"
      />
      {again.offline ? <Txt variant="sub">{tb("ask.offline")}</Txt> : null}
    </>
  );
}

export type AskedPageProps = {
  onBack: () => void;
  /** The request; null until it's read, or when it can't be. */
  view: AskedView | null;
  stopped: DayStopped | { kind: "gone" } | null;
  stale: DayStale | null;
  again: AskAction;
  onShop: (publicId: string) => void;
  /** « Réserver » at one of the answers; null offline, where it's held (T52). */
  onReserve: ((answerId: string) => void) | null;
  /** « Voir les prix des boutiques »: the pack's own page. */
  onPrices: () => void;
};

/** B12 · Réponse privée, Prix publié, and the same page while shops may still answer or once none did. */
export function AskedPage({ onBack, view, stopped, stale, again, onShop, onReserve, onPrices }: AskedPageProps) {
  return (
    <Screen
      title={tb("ask.title")}
      onBack={onBack}
      backLabel={tb("daily.back")}
      testID={view ? "asked" : "asked-waiting"}
    >
      {stale ? <Stale stale={stale} /> : null}
      {view ? <PackHead entry={view.entry} detail={view.detail} /> : null}
      {stopped?.kind === "gone" ? <Txt testID="asked-gone">{tb("ask.gone")}</Txt> : null}
      {stopped && stopped.kind !== "gone" ? <Stopped stopped={stopped} loading={tb("ask.loading")} /> : null}
      {view && !stopped ? <Stands view={view} again={again} /> : null}
      {view?.answers.map((answer) => (
        <Answer key={answer.id} answer={answer} onShop={onShop} onReserve={onReserve} />
      ))}
      {view?.retail ? (
        <View style={styles.answer} testID="asked-retail">
          <View style={styles.lines} accessible accessibilityLabel={`${tb("ask.retailTitle")}. ${view.retail.spoken}`}>
            <Txt variant="section">{tb("ask.retailTitle")}</Txt>
            <Txt variant="strong">{view.retail.shop}</Txt>
            <Txt variant="amount">{view.retail.amount}</Txt>
            <Txt variant="sub">{view.retail.says}</Txt>
          </View>
          <Link label={tb("ask.retail")} onPress={onPrices} testID="asked-prices" />
        </View>
      ) : null}
    </Screen>
  );
}

export type AskedListProps = {
  onBack: () => void;
  /** One line a pack; null until they're read. */
  rows: readonly AskedRowView[] | null;
  stopped: DayStopped | null;
  stale: DayStale | null;
  onOpen: (inquiryId: string) => void;
  /** « Demander à nouveau » on a line, by its request. */
  againOf: (inquiryId: string) => AskAction;
};

/** B08 · Prix demandés. */
export function AskedListPage({ onBack, rows, stopped, stale, onOpen, againOf }: AskedListProps) {
  return (
    <Screen
      title={tb("ask.mine")}
      onBack={onBack}
      backLabel={tb("daily.back")}
      testID={rows ? "asked-list" : "asked-list-waiting"}
    >
      {stale ? <Stale stale={stale} /> : null}
      {stopped ? <Stopped stopped={stopped} loading={tb("ask.loading")} /> : null}
      {rows?.length === 0 ? <Txt testID="asked-empty">{tb("ask.empty")}</Txt> : null}
      {rows && rows.length > 0 ? (
        <View>
          {rows.map((row) => {
            if (!row.again)
              return (
                <RowLink
                  key={row.id}
                  title={row.title}
                  line={row.line}
                  spoken={row.spoken}
                  onPress={() => {
                    onOpen(row.id);
                  }}
                  testID={`asked-row-${row.id}`}
                />
              );
            const again = againOf(row.id);
            return (
              <View key={row.id} style={styles.ended} testID={`asked-row-${row.id}`}>
                <View accessible accessibilityLabel={row.spoken} style={styles.lines}>
                  <Txt variant="strong">{row.title}</Txt>
                  {row.line === null ? null : <Txt variant="sub">{row.line}</Txt>}
                </View>
                <NoticeLine notice={again.notice} />
                <Link
                  label={tb("ask.again")}
                  role="button"
                  accessibilityLabel={tb("ask.againOf", { product: row.title })}
                  onPress={again.onAsk}
                  disabled={again.busy || again.offline || again.held}
                  testID={`asked-again-${row.id}`}
                />
              </View>
            );
          })}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  lines: { gap: 4 },
  answer: { gap: 12, borderTopWidth: 1, borderTopColor: hairline.row, paddingTop: 16 },
  // As wide as its words, 170 points at least, as the comparison's (src/screens/Daily.tsx).
  action: { alignSelf: "flex-start", minWidth: 170, maxWidth: "100%" },
  ended: { paddingTop: 12, borderBottomWidth: 1, borderBottomColor: hairline.row },
});
