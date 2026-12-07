import { describe, expect, it } from "vitest";
import { lintEntry, type CopyRule } from "./rules.ts";
import type { Audience } from "./strings.ts";

// French punctuation's spaces, written out so the tests show which one each string holds.
const NBSP = "\u00A0";
const NNBSP = "\u202F";

function rules(text: string, audience: Audience = "buyer", key = "screen.title"): CopyRule[] {
  return lintEntry(audience, { key, text }).map((f) => f.rule);
}

function matches(text: string, audience: Audience = "buyer", key = "screen.title"): string[] {
  return lintEntry(audience, { key, text }).map((f) => f.match);
}

describe("the UI/UX spec's own strings pass", () => {
  // ux §23, "French copy and status rules", with the amounts as placeholders (T48) and the
  // no-break spaces T48 asks for.
  const buyer: [string, string][] = [
    ["prices.empty", "Aucun prix récent dans tes zones."],
    ["offers.empty", "Aucune offre récente dans tes zones."],
    ["prices.ask", "Demander le prix"],
    ["search.widen", "Élargir la recherche"],
    ["pickup.outside", "Retrait à {zone}, en dehors de tes zones."],
    ["pickup.accept", "Je peux retirer l’article à {zone}."],
    ["stock.conflict", "La taille {size} vient d’être réservée."],
    ["offer.revised", "La boutique a modifié son offre."],
    ["payment.pending", "Ton paiement est en cours de vérification. Ne paie pas une deuxième fois."],
    ["campaign.full", "Toutes les places sont prises pour le moment."],
    ["participation.cancelled", "Ta participation est annulée."],
    ["refund.pending", "Remboursement en cours"],
    ["refund.overdue", "Ton remboursement doit être vérifié."],
    ["refund.toReturn", "{amount} à rembourser"],
    ["checkout.offline", "Connexion nécessaire pour vérifier ce paiement."],
    ["campaign.participation.confirmed.title", `Ton acompte est confirmé. Tu participes${NNBSP}!`],
    ["refund.confirmed.amount", "{amount} remboursés"],
    ["refund.confirmed.label", "Remboursé"],
    ["price.final.label", "Prix final · {amount}"],
    ["pickup.due", "À payer au retrait · {amount}"],
    ["home.cta", "Continuer dans Mon Bro"],
    ["prices.today", "Aujourd’hui à 09:05"],
    ["tabs.plans", "Bons plans"],
    ["plans.intro", "Les bons plans de tes zones"],
    ["plans.buying", "Crée un Plan d’achat"],
    ["plans.offering", "Les Plans d'offre près de toi"],
    ["request.start", "Trouve-moi ça"],
    ["prices.title", "Le Prix du Jour"],
    ["question", `Tu veux le retirer à {zone}${NBSP}?`],
    ["link", "Ouvre https://monbro.example/c/abc?ref=wa pour voir le plan."],
    // brand p4, "French voice".
    ["request.line", "Les boutiques cherchent pour toi."],
    ["prices.line", "Compare les prix des boutiques."],
    ["plans.line", "Ensemble, payons moins."],
    ["plan.addZone", `Ajouter {zone} à ce plan${NNBSP}?`],
    ["checkout.pay", "Payer {amount}"],
  ];
  it.each(buyer)("%s", (key, text) => {
    expect(lintEntry("buyer", { key, text })).toEqual([]);
  });

  const pro: [string, string][] = [
    ["prices.reconfirmed", "{confirmed} prix confirmés. {failed} prix reste à vérifier."],
    ["prices.review", "Revoir le prix"],
    ["pickup.unconfirmed", "Remise non confirmée."],
    ["mode", "Espace Pro"],
    ["offer.send", `Envoyez votre offre${NBSP}: elle reste privée.`],
  ];
  it.each(pro)("%s (pro)", (key, text) => {
    expect(lintEntry("pro", { key, text })).toEqual([]);
  });

  it("Studio's name", () => {
    expect(lintEntry("studio", { key: "title", text: "Founder Studio" })).toEqual([]);
  });
});

describe("product names (T47)", () => {
  it.each([
    ["trouve-moi ça", "trouve-moi ça"],
    ["Trouve moi ça", "Trouve moi ça"],
    ["Trouve-moi ca", "Trouve-moi ca"],
    ["le prix du jour", "prix du jour"],
    ["Le Prix Du Jour", "Prix Du Jour"],
    ["Les Bons Plans", "Bons Plans"],
    ["un plan d’achat", "plan d’achat"],
    ["Plan d'Achat", "Plan d'Achat"],
    ["Plan dachat", "Plan dachat"],
    ["Plan d’Offre", "Plan d’Offre"],
    ["Espace pro", "Espace pro"],
    ["EspacePro", "EspacePro"],
    ["Founder studio", "Founder studio"],
    ["MonBro", "MonBro"],
    ["mon bro", "mon bro"],
    ["Mon-Bro", "Mon-Bro"],
  ])("%s", (text, match) => {
    expect(rules(text)).toEqual(["product-name"]);
    expect(matches(text)).toEqual([match]);
  });

  it("leaves other words alone", () => {
    expect(rules("Ton espace professionnel et ton montant")).toEqual([]);
    expect(rules("Mon brouillon")).toEqual([]);
  });
});

describe("register (T47)", () => {
  it("refuses vous in buyer and shared copy", () => {
    expect(matches("Vous pouvez retirer votre article et vos achats.")).toEqual(["Vous", "votre", "vos"]);
    expect(rules("Merci pour votre achat.", "shared")).toEqual(["register"]);
  });

  it("refuses tu in shop, Studio and shared copy", () => {
    for (const audience of ["pro", "studio", "shared"] as const) {
      expect(matches("Tu as reçu ton offre, ta demande, tes prix et toi.", audience)).toEqual([
        "Tu",
        "ton",
        "ta",
        "tes",
        "toi",
      ]);
      expect(matches("On te prévient s’il t’intéresse.", audience)).toEqual(["te", "t’"]);
    }
  });

  it("lets each audience use its own", () => {
    expect(rules("Ton offre est prête.")).toEqual([]);
    expect(rules("Votre offre est prête.", "pro")).toEqual([]);
    expect(rules("Voir les demandes", "studio")).toEqual([]);
  });

  it("reads vous in a compound, which is the vous form", () => {
    // "Rends-toi sur", for a buyer.
    expect(matches("Rendez-vous sur la page")).toEqual(["vous"]);
  });

  it("reads whole words only", () => {
    expect(rules("Tester la tenue, voster", "pro")).toEqual([]);
    expect(rules("Des vosges, un vote")).toEqual([]);
  });

  it("doesn't read a placeholder's name as copy", () => {
    expect(rules("Bonjour {vos}", "buyer")).toEqual([]);
  });
});

describe("status words only under their keys (T34, T37, T41)", () => {
  it.each([
    [`Tu participes${NNBSP}!`, "campaign.join.title"],
    ["Ton acompte est confirmé.", "checkout.pending"],
    ["{amount} remboursés", "refund.pending.amount"],
    ["Remboursé", "refund.label"],
    ["Ta participation est remboursée.", "participation.cancelled"],
    ["Remboursement confirmé", "refund.status"],
    ["Prix final · {amount}", "price.provisional.label"],
    ["Le prix final sera connu à la clôture.", "campaign.help"],
  ])("%s under %s", (text, key) => {
    expect(rules(text, "buyer", key)).toEqual(["status-key"]);
  });

  it("reads keys by whole segments, in order", () => {
    expect(rules("Remboursé", "buyer", "refund.confirmed")).toEqual([]);
    expect(rules("Remboursé", "buyer", "a.refund.confirmed.b")).toEqual([]);
    expect(rules("Remboursé", "buyer", "refundX.confirmed")).toEqual(["status-key"]);
    expect(rules("Remboursé", "buyer", "confirmed.refund")).toEqual(["status-key"]);
    expect(rules("Prix final", "buyer", "price.finalized")).toEqual(["status-key"]);
  });

  it("leaves the words that only look alike", () => {
    expect(rules("Si tu participes, tu paies un acompte.")).toEqual([]);
    expect(rules("Remboursement en cours")).toEqual([]);
    expect(rules("{amount} à rembourser")).toEqual([]);
  });
});

describe("French punctuation (T48)", () => {
  it.each([
    ["Prêt ?", " ?"],
    ["Prêt?", "t?"],
    ["Attention : retrait", " :"],
    ["Attention: retrait", "n:"],
    ["Un ; deux", " ;"],
    ["Bravo !", " !"],
    ["Prêt à {zone}?", "\uFFFC?"],
  ])("%s", (text, match) => {
    expect(rules(text)).toEqual(["punctuation"]);
    expect(matches(text)).toEqual([match]);
  });

  it("takes either no-break space", () => {
    expect(rules(`Prêt${NBSP}?`)).toEqual([]);
    expect(rules(`Prêt${NNBSP}?`)).toEqual([]);
  });

  it("lets a time of day, a web address and a doubled mark pass", () => {
    expect(rules("Aujourd’hui à 09:05")).toEqual([]);
    expect(rules("Voir https://monbro.example/p?id=1&a=b")).toEqual([]);
    expect(rules("Va sur monbro.bf/plans")).toEqual([]);
    expect(rules(`Vraiment${NNBSP}?!`)).toEqual([]);
  });
});

describe("amounts come from the formatter (T48)", () => {
  it.each([
    [`15${NNBSP}000${NBSP}F CFA`, ["CFA", `15${NNBSP}000${NBSP}F`]],
    ["5000 FCFA", ["CFA"]],
    ["Prix : 500 F", ["500 F"]],
    ["treize mille francs", ["francs"]],
    ["en XOF", ["XOF"]],
  ])("%s", (text, found) => {
    expect(
      lintEntry("buyer", { key: "k", text })
        .filter((f) => f.rule === "amount")
        .map((f) => f.match),
    ).toEqual(found);
  });

  it("leaves numbers that aren't amounts", () => {
    expect(rules("Code à 6 chiffres envoyé au +226 70 00 00 00")).toEqual([]);
    expect(rules("Expire dans 24 h")).toEqual([]);
  });
});

describe("nothing outside V1 (T62)", () => {
  it.each(["La Force du Nombre", "Bons plans du jour", "Déstockage", "destockage géant"])("%s", (text) => {
    expect(rules(text)).toContain("outside-v1");
  });
});

it("names every finding's rule, match and invariant", () => {
  const [finding] = lintEntry("buyer", { key: "k", text: "Votre offre" });
  expect(finding).toEqual({
    rule: "register",
    match: "Votre",
    message: '"Votre" in buyer copy: buyers are addressed with tu (T47)',
  });
});
