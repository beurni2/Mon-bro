// « Compte de versement » in words (src/pro/accountWords.ts; M18; Stage 4, slice 5): the account by its last two digits
// (T13), « Vérifié » by the partner's word alone, and what the payouts wait for (FQ129).
import { labAccount } from "../fixtures/lab.ts";
import { accountPageOf } from "../src/pro/accountWords.ts";

const plain = (text: string | undefined) => (text ?? "").replace(/\s+/gu, " ");
const said = (read: Parameters<typeof accountPageOf>[0], at = labAccount.now) => {
  const { account } = accountPageOf(read, at);
  return (
    account && [account.line, { text: account.state }, account.waits, account.given].map((one) => plain(one?.text))
  );
};

test("F10: the network, the last two digits, « Vérifié », and when it was given", () => {
  expect(said(labAccount.verified)).toEqual([
    "Réseau A · numéro se terminant par 42",
    "Vérifié",
    "",
    "Enregistré le 20 novembre à 9 h",
  ]);
  expect(accountPageOf(labAccount.verified, labAccount.now).account?.line.spoken).toBe(
    "Réseau A, numéro se terminant par 42",
  );
  expect(accountPageOf(labAccount.none, labAccount.now)).toEqual({ simulated: true, account: null });
});

test("what the payouts wait for: the check and the 72 hours, the 72 hours alone, or another number", () => {
  expect(said(labAccount.checking)?.slice(1, 3)).toEqual([
    "Vérification en cours",
    "Vos versements attendent cette vérification, et au moins jusqu’au 11 décembre à 10 h.",
  ]);
  expect(said(labAccount.waiting)?.slice(1, 3)).toEqual(["Vérifié", "Aucun versement avant le 11 décembre à 10 h."]);
  expect(said(labAccount.refused)?.slice(1, 3)).toEqual([
    "Refusé",
    "Vos versements attendent, car ce compte ne peut pas les recevoir. Il faut l’enregistrer de nouveau, ou en choisir un autre.",
  ]);
  expect(plain(accountPageOf(labAccount.waiting, labAccount.now).account?.waits?.spoken)).toContain(
    "vendredi 11 décembre 2026",
  );
});

test("the 72 hours end at the server's time, to the second, and nothing says they still run after it (T1)", () => {
  const before = "2026-12-11T09:59:59.000Z";
  const end = "2026-12-11T10:00:00.000Z";
  expect(said(labAccount.waiting, before)?.[2]).not.toBe("");
  expect(said(labAccount.waiting, end)?.[2]).toBe("");
  expect(said(labAccount.checking, end)?.[2]).toBe("Vos versements attendent cette vérification.");
});
