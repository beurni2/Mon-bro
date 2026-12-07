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

describe("the UI/UX spec's own strings pass, with the product names capitalised (FQ27)", () => {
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
    // FQ27 (ADR-030): the UI/UX spec's lower-case names, capitalised.
    ["plans.create", "Créer un Plan d’achat"],
    ["plan.publish", "Publier le Plan d’achat"],
    ["plans.offeringTab", "Les Plans d’offre"],
    ["plans.buyingTab", "Les Plans d’achat"],
    ["notification.proposal", "Une boutique a proposé un Plan d’offre"],
    // ux line 490: not a confirmation, so it needs no status key.
    ["participation.unconfirmed", "Ta participation n’est pas confirmée"],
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
    // M04's commercial actions (ux §16), capitalised (FQ27, ADR-030).
    ["dashboard.createOffer", "Créer un Plan d’offre"],
    ["dashboard.confirmPrices", "Confirmer mes Prix du Jour"],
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
    ["Le Prix Du Jour", "Prix Du Jour"],
    ["Les Bons Plans", "Bons Plans"],
    ["Plan d'Achat", "Plan d'Achat"],
    ["Plan dachat", "Plan dachat"],
    ["Plan d’Offre", "Plan d’Offre"],
    ["Espace pro", "Espace pro"],
    ["EspacePro", "EspacePro"],
    ["Founder studio", "Founder studio"],
    ["MonBro", "MonBro"],
    ["mon bro", "mon bro"],
    ["Mon-Bro", "Mon-Bro"],
    ["Prix du jour", "Prix du jour"],
    ["prix du Jour", "prix du Jour"],
    ["Plan d\u2018achat", "Plan d\u2018achat"],
    ["Plan d\u02BCachat", "Plan d\u02BCachat"],
    ["Trouve\u2011moi ça", "Trouve\u2011moi ça"],
    ["Trouves-moi ça", "Trouves-moi ça"],
    ["Espace Pros", "Espace Pros"],
    ["plan D’achat", "plan D’achat"],
    ["Trouve-moi-ça", "Trouve-moi-ça"],
    ["Trouve-moiça", "Trouve-moiça"],
    ["Trouve moi-ça", "Trouve moi-ça"],
    ["Mon\u2013Bro", "Mon\u2013Bro"],
    ["Espace\u2014Pro", "Espace\u2014Pro"],
    ["Founder\u2212Studio", "Founder\u2212Studio"],
    // FQ27 (ADR-030): always capitalised, so the UI/UX spec's lower-case strings fail.
    ["Créer un plan d’offre", "plan d’offre"],
    ["Confirmer mes prix du jour", "prix du jour"],
    ["Publier le plan d’achat", "plan d’achat"],
    ["Les plans d’offre", "plans d’offre"],
    ["Une boutique a proposé un plan d’offre", "plan d’offre"],
    ["plan d’offre publié.", "plan d’offre"],
    ["Merci. prix du jour mis à jour", "prix du jour"],
    ["Prêt\u00A0? plans d’achat ouverts", "plans d’achat"],
    ["Titre\nbons plans", "bons plans"],
    ["« plan d’achat » publié", "plan d’achat"],
  ])("%s", (text, match) => {
    expect(rules(text)).toEqual(["product-name"]);
    expect(matches(text)).toEqual([match]);
  });

  it("takes the capitalised names anywhere in a sentence", () => {
    expect(rules("Crée ton Plan d’achat. Les Plans d’offre arrivent.")).toEqual([]);
    expect(rules("Nouveau\u00A0: Plan d’offre de {shop}")).toEqual([]);
    expect(rules("{count} Plans d’achat ouverts")).toEqual([]);
    expect(rules("Plan d’achat publié. Prix du Jour mis à jour.")).toEqual([]);
  });

  it("takes bons plans in either case mid-sentence, and capitalised at a sentence's start", () => {
    expect(rules("Les bons plans de tes zones. Bons plans du quartier\u00A0!")).toEqual([]);
    expect(rules("Ouvre l’onglet Bons plans.")).toEqual([]);
    expect(rules("Merci. bons plans à venir")).toEqual(["product-name"]);
  });

  it("leaves other words alone", () => {
    expect(rules("Ton espace professionnel et ton montant")).toEqual([]);
    expect(rules("Mon brouillon")).toEqual([]);
    expect(rules("C’est un bon plan.")).toEqual([]);
  });
});

describe("register (T47)", () => {
  it("refuses vous in buyer and shared copy", () => {
    expect(matches("Vous pouvez retirer votre article et vos achats.")).toEqual(["Vous", "votre", "vos"]);
    expect(rules("Merci pour votre achat.", "shared")).toEqual(["register"]);
    expect(matches("Le choix est le vôtre, les vôtres aussi.")).toEqual(["vôtre", "vôtres"]);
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
      expect(matches("La boutique est la tienne, et les prix les tiens.", audience)).toEqual([
        "la tienne",
        "les tiens",
      ]);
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

  it("leaves the verb tenir, which looks like the possessive", () => {
    expect(rules("Il faut que votre prix tienne jusqu’à {date}.", "pro")).toEqual([]);
    expect(rules("Nous tenons à vous remercier, et je tiens à le dire.", "pro")).toEqual([]);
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
    ["Prix  final", "price.provisional.label"],
    [`Prix${NBSP}final`, "price.provisional.label"],
    ["TU PARTICIPES", "campaign.join.title"],
    [`Tu${NBSP}participes`, "campaign.join.title"],
    ["Ton  acompte est confirmé.", "checkout.pending"],
    ["remboursement  confirmé", "refund.status"],
    ["Ta participation est confirmée.", "participation.status"],
    ["Ton remboursement a été confirmé.", "refund.status"],
    // A decomposed "é" (e and U+0301) is the same word.
    ["Rembourse\u0301", "refund.label"],
    // The confirmation, however it's put.
    ["Toi aussi tu participes.", "campaign.join.title"],
    ["Ainsi tu participes au plan.", "campaign.join.title"],
    ["Puisque tu participes, partage le plan.", "campaign.join.title"],
    ["Maintenant que tu participes, partage le plan.", "campaign.join.title"],
    ["Ta place est confirmée.", "campaign.status"],
    ["Ton acompte a été confirmé.", "checkout.pending"],
    ["Ta participation a été confirmée.", "participation.status"],
    ["Remboursement effectué", "refund.status"],
    ["Remboursements effectués", "refund.status"],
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
    expect(rules("Quand tu participes, ta place est gardée.")).toEqual([]);
    expect(rules("Lorsque tu participes, tu choisis ta zone.")).toEqual([]);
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
    expect(rules("Ouvre whatsapp://send?text=x")).toEqual([]);
    expect(rules("Écris à mailto:aide@monbro.example?subject=Aide")).toEqual([]);
    expect(rules("Appelle tel:+22670000000")).toEqual([]);
    expect(rules(`Vraiment${NNBSP}?!`)).toEqual([]);
  });
});

describe("only a link with its scheme is set aside", () => {
  it("doesn't let a missing space after a full stop hide words", () => {
    expect(rules("Prix final.Merci", "buyer", "price.provisional.label")).toEqual(["status-key"]);
    expect(rules("Tu participes.Bravo", "buyer", "checkout.pending")).toEqual(["status-key"]);
    expect(rules("Merci pour votre.achat")).toEqual(["register"]);
  });

  it("reads a bare domain as copy: write links with their scheme", () => {
    expect(rules("Va sur monbro.bf/plans")).toEqual(["product-name"]);
    expect(rules("Va sur https://monbro.bf/plans")).toEqual([]);
  });
});

describe("amounts come from the formatter (T48)", () => {
  it.each([
    [`15${NNBSP}000${NBSP}F CFA`, ["CFA", `15${NNBSP}000${NBSP}F`]],
    ["5000 FCFA", ["FCFA"]],
    ["Prix : 500 F", ["500 F"]],
    ["treize mille francs", ["francs"]],
    ["en XOF", ["XOF"]],
    ["Payer 3 000 f", ["3 000 f"]],
    ["15 000 fr", ["15 000 fr"]],
    ["15 000 Frs", ["15 000 Frs"]],
    ["15000FCFA", ["FCFA"]],
    // The formatter's output already carries the franc sign.
    ["Payer {amount} F", ["\uFFFC F"]],
    ["Total 15 000 F.CFA", ["CFA", "15 000 F"]],
  ])("%s", (text, found) => {
    expect(
      lintEntry("buyer", { key: "k", text })
        .filter((f) => f.rule === "amount")
        .map((f) => f.match),
    ).toEqual(found);
  });

  it("flags a currency after a placeholder under a status key too", () => {
    expect(rules("{amount} F remboursés", "buyer", "refund.confirmed.amount")).toEqual(["amount"]);
  });

  it("leaves words that only contain the letters", () => {
    expect(rules("Un accueil franc chez CFAO")).toEqual([]);
  });

  it("leaves numbers that aren't amounts", () => {
    expect(rules("Code à 6 chiffres envoyé au +226 70 00 00 00")).toEqual([]);
    expect(rules("Expire dans 24 h")).toEqual([]);
  });
});

describe("nothing outside V1 (T62)", () => {
  it.each([
    "La Force du Nombre",
    "Force-du-Nombre",
    "Bons plans du jour",
    "Bon plan du jour",
    "Déstockage",
    "destockage géant",
    "De\u0301stockage",
  ])("%s", (text) => {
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
