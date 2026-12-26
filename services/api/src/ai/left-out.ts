// The buyer's words that no value of the model's answer holds, in Le Prix du Jour (T67; docs/plans/stage-3-price-evaluation.md
// section 7): « olive » of « huile d'olive » when it kept « huile » and « 5 litres ». Each may tell the product from
// another: ../price-guidance.ts `asHeard` looks for the packs they all call, and asks the buyer otherwise. A word this
// file knows to tell nothing is passed over; one it doesn't know costs a tap. So a word stays off its lists when a
// product here is told by it (« sel fin », « lait premier âge », « huile de maïs », « iphone 14 plus »).

import { REMOVED } from "@monbro/domain/text";

import { inFigures } from "./amounts.ts";
import { LINKS, refusals, wordsOf, writtenAt, type Word } from "./facts.ts";
import { singular } from "./vocabulary.ts";

/** What holds a pack, whose size alone counts: « 2 sacs », « le bidon ». */
const HOLDERS = new Set(
  [
    ...["sac", "sacs", "bidon", "carton", "boite", "paquet", "sachet", "bouteille", "pot", "pots", "seau"],
    ...["seaux", "canette", "jerrican", "fut", "futs", "barquette", "caisse", "palette", "rouleau", "unite"],
    ...["piece", "pack", "packs", "format", "emballage"],
  ].map(singular),
);
/** « Un grand sac », « petit bidon »: of the holder, never of the product (« petit pois »). */
const HOW_BIG = new Set(["petit", "petite", "grand", "grande", "gros", "grosse", "moyen", "moyenne", "mini"]);
/** What a number measures: « 25 kg », « 43 pouces ». */
const MEASURES = new Set(
  [
    ...["kg", "kilo", "kilogramme", "g", "gr", "gramme", "tonne", "l", "litre", "cl", "ml", "centilitre"],
    ...["millilitre", "m", "cm", "mm", "metre", "pouce", "go", "gb", "giga", "to", "watt", "w", "volt", "v"],
  ].map(singular),
);
/** What it counts beside a product: « 2 fois », « 3 jours ». */
const COUNTED = new Set(
  [...["fois", "jour", "jours", "semaine", "mois", "an", "ans", "heure", "client", "secteur"]].map(singular),
);
/** What makes it a price: « 15 000 F », « 15 mille ». */
const MONEY = new Set(["f", "fr", "frs", "franc", "fcfa", "cfa", "xof", "k", "mil", "mille", "million"]);
/** « Iphone 14 plus », « 13 pro max »: of a model's name after its figure, and nothing anywhere else. */
const VARIANTS = new Set(["plus", "max", "mini"]);
/** What joins a word to the product after it: « concentré de tomate », « chargeur pour iphone 13 ». */
const JOINS = new Set(["de", "d", "en", "pour", "au", "aux", "a"]);
/** What may stand between the two: « chargeur pour mon iphone ». */
const BETWEEN = new Set([...LINKS, "mon", "ma", "mes", "ton", "ta", "tes", "son", "sa", "ses", "notre", "votre"]);
/** What leads to another product after « et »: « et du sucre », « et aussi huile d'arachide ». */
const ANOTHER = new Set(["aussi", "du", "des", "un", "une"]);
/** What a pack's size goes by, never « 4G » nor « l'unité ». */
const PACKED = new Set(["kg", "kilo", "gramme", "litre", "cl", "ml"]);
/** Where a buyer is or goes, before a name of its own: « à Gounghin ». */
const TOWARDS = new Set(["a", "vers", "sur", "chez"]);
/** Words that tell no product from another. */
const TELLS_NOTHING = new Set(
  [
    // When.
    ...["aujourd", "aujourdhui", "aujourdui", "hui", "auj", "hier", "demain", "maintenant", "actuellement"],
    ...["actuel", "jour", "jours", "matin", "midi", "soir", "semaine", "mois", "an", "ans", "annee", "saison"],
    ...["moment", "date", "heure", "avant", "apres", "deja", "encore", "toujours", "vite", "urgent"],
    ...["rapidement", "suite", "dernier", "derniere"],
    // How much, and what they pay.
    ...["combien", "prix", "tarif", "cout", "coute", "coutent", "vaut", "valent", "revient", "somme", "argent"],
    ...["f", "fr", "frs", "franc", "fcfa", "cfa", "xof", "budget", "max", "maxi", "maximum", "min", "minimum"],
    ...["total", "cher", "chere", "marche", "promo", "promotion", "reduction", "bas", "abordable", "augmente"],
    ...["baisse", "kg", "kilo", "kilogramme", "gramme", "tonne", "litre", "demi", "demie", "quart", "taille"],
    ...["poids", "numero"],
    // What they do or ask.
    ...["fait", "font", "faire", "est", "sont", "etre", "soit", "serait", "etait", "a", "ai", "as", "avez"],
    ...["ont", "avoir", "aurait", "auriez", "va", "vont", "peut", "peux", "pouvez", "pouvoir", "possible"],
    ...["faut", "faudrait", "doit", "cherche", "chercher", "cherchons", "recherche", "veux", "veut", "voulais"],
    ...["voudrais", "voudrait", "voulons", "aimerais", "souhaite", "souhaiterais", "desire", "achat", "achete"],
    ...["acheter", "prends", "prendre", "prendrais", "commande", "commander", "reserve", "reserver", "vend"],
    ...["vends", "vendez", "vendent", "vendu", "vendre", "vente", "propose", "proposez", "trouve", "trouver"],
    ...["donne", "donnez", "donner", "montre", "montrez", "montrer", "voir", "savoir", "connaitre", "sais"],
    ...["dire", "dis", "dites", "compare", "comparer", "regarde", "lance", "lancer", "groupe", "besoin"],
    ...["envie", "habite"],
    // Who, where, and the small words around.
    ...["il", "ils", "elle", "elles", "y", "on", "je", "j", "nous", "vous", "tu", "te", "t", "me", "moi"],
    ...["toi", "lui", "eux", "qui", "que", "qu", "quel", "quelle", "quoi", "comment", "ou", "quand", "pourquoi"],
    ...["lequel", "laquelle", "c", "ce", "cet", "cette", "ces", "cela", "ca", "ya", "cb", "s", "se", "si", "n"],
    ...["ne", "pas", "pa", "non", "oui", "ok", "rien", "jamais", "aucun", "aucune", "ni", "sans", "san", "ss"],
    ...["sauf", "meme", "aussi", "plus", "moins", "ainsi", "ma", "mon", "mes", "ta", "tes", "sa", "ses"],
    ...["notre", "nos", "votre", "vos", "leur", "leurs", "chez", "ici", "dans", "sur", "pour", "vers", "pres"],
    ...["proche", "par", "au", "aux", "entre", "contre", "environ", "presque", "juste", "seulement"],
    ...["exactement", "peu", "plusieurs", "tout", "toute", "tous", "toutes", "chaque", "famille", "maison"],
    ...["gens", "client", "mere", "boutique", "magasin", "vendeur", "vendeuse", "commerce", "commercant"],
    ...["quartier", "secteur", "ville", "zone", "coin", "ouaga", "ouagadougou", "bobo", "dioulasso", "burkina"],
    ...["faso", "livraison", "livrer", "domicile", "detail"],
    // How they greet.
    ...["svp", "stp", "plait", "merci", "bonjour", "bonsoir", "salut", "slt", "bjr", "bsr", "avance"],
    ...["monsieur", "madame", "frere", "ami", "patron", "chef"],
    // How good, and what everything is: every pack here is new.
    ...["bon", "bons", "bonne", "tres", "trop", "bien", "haute", "excellent", "excellente", "meilleur"],
    ...["meilleure", "qualite", "marque", "autre", "neuf", "neufs", "neuve", "nouveau", "nouvelle", "vrai"],
    ...["disponible", "dispo", "stock", "preference", "type", "genre", "sorte", "modele", "produit", "article"],
    ...["chose", "truc"],
    // What a second message begins with, and what it's all for.
    ...["plutot", "finalement", "prefere", "celui", "celle", "ceux", "celles", "donc", "alors", "accord", "mets"],
    ...["mettez", "parle", "suffit", "uniquement", "voila", "temps", "quelqu", "connait", "manger", "restaurant"],
    ...["ramadan", "careme", "tabaski", "noel", "mari", "epouse"],
    // How to reach them: « appelle-moi au 70 12 34 56 ». What they ask of someone alone, never what a product is for:
    // « montre pour appeler », « imprimante pour envoyer », « téléphone avec WhatsApp ».
    ...["appelle", "appelez", "appellez", "rappelle", "rappelez", "telephonez", "contacte", "contactez"],
    ...["ecris", "ecrivez", "reponds", "repondez", "envoie", "envoyez", "joignable", "voici", "veuillez"],
    // What stands for a phone or an address taken out of the words (T68).
    ...wordsOf(REMOVED).map(({ text }) => text),
  ].map(singular),
);
/** Whether a folded word tells no product from another. */
export const tellsNothing = (word: string): boolean =>
  LINKS.has(word) || TELLS_NOTHING.has(singular(word)) || HOLDERS.has(singular(word));

/** What the words hold of the product, and where the rest of them is about it. */
interface Kept {
  /** The words that call it, which its name or its category takes. */
  readonly called: readonly number[];
  /** Those another value takes, or that are another's. */
  readonly held: ReadonlySet<number>;
  /** The part of the words that's about it, from the first place to the one before the last. */
  readonly from: number;
  readonly to: number;
  /** What a product here is called first: « huile » of « Huile d'arachide Koula ». */
  readonly kinds: ReadonlySet<string>;
}

/**
 * The places of `words`, those of `text`, that nothing kept and that may tell the product from another: from what it's
 * called on, and just before it (« basmati riz », « concentré de tomate »); or anywhere when nothing calls it
 * (« chargeur Samsung » of a brand alone). A refusal goes with what it refuses (« pas de palme », « sans fil »).
 * Never a place's name (« à Gounghin »), a price or a count (« 15 000 F », « 2 sacs »), several sizes of which any will do
 * (« de 5 à 10 kg »), nor another product a followed one is called by (« et de l'huile »).
 */
export function leftOut(text: string, words: readonly Word[], { called, held, from, to, kinds }: Kept): number[] {
  const at = (place: number) => words[place]?.text ?? "";
  const beside = (place: number, other: number) => (words[other]?.clause === words[place]?.clause ? at(other) : "");
  // « Mil » is a number after another one (« 15 mil »), and the grain otherwise.
  const digits = (place: number) => /^\d+$/u.test(at(place));
  const counted = (place: number): boolean =>
    digits(place) || (/^\d/u.test(inFigures(at(place))) && (at(place) !== "mil" || (place > 0 && counted(place - 1))));
  const again = new Set(called.map((place) => singular(at(place))));
  const holds = (place: number, other: number) => HOLDERS.has(singular(beside(place, other)));
  const refused = refusals(words);
  const there = placesNamed(text, words);
  const aside = new Set([...sizesNamed(text, words, held), ...anotherNamed(words, called, kinds)]);
  const left = new Set<number>();
  /** Whether it's a part of a model's name with a figure: « 14 » of « iphone 14 », « pro » of « iphone 13 pro ». */
  const ofModel = (place: number) =>
    counted(place) || left.has(place) || (called.includes(place) && called.some((each) => counted(each)));
  const nothing = (place: number) => {
    const [word, before] = [singular(at(place)), beside(place, place - 1)];
    if (held.has(place) || again.has(word) || there.has(place) || aside.has(place)) return true;
    if (word === "mais") return words[place]?.but === true;
    // « Une montre qui appelle ».
    if (word === "appelle" && before === "qui") return false;
    if (before === "taille" && !LINKS.has(word)) return false;
    if (VARIANTS.has(word) && !counted(place + 1) && ofModel(place - 1)) return false;
    if (word === "gros" && (before === "en" || before === "de")) return true;
    if (word === "cote" && before === "a") return true;
    const big =
      HOW_BIG.has(word) && (holds(place, place + 1) || (holds(place, place - 1) && !called.includes(place + 1)));
    return big || tellsNothing(at(place)) || (MEASURES.has(word) && counted(place - 1));
  };
  const keep = (place: number) => {
    const refusal = refused.get(place);
    if (refusal !== undefined) left.add(refusal);
    left.add(place);
  };

  const known = [...called, ...held].filter((place) => from <= place && place < to);
  if (known.length === 0) return [];
  const start = called[0];
  for (let place = start === undefined ? from : Math.min(...known); place < to; place += 1) {
    if (!counted(place) || held.has(place) || aside.has(place) || again.has(at(place))) {
      if (!nothing(place)) keep(place);
      continue;
    }
    let end = place + 1;
    while (end < to && counted(end) && !held.has(end) && !aside.has(end) && words[end]?.clause === words[place]?.clause)
      end += 1;
    const run = Array.from({ length: end - place }, (_, each) => place + each);
    const after = beside(place, end);
    // The last number of the run, « 250 000 » of « 13 250 000 »: the one what follows is about. All of it in letters.
    let last = run.length - 1;
    while (last > 0 && /^\d{3}$/u.test(at(run[last] ?? 0)) && digits(run[last - 1] ?? 0)) last -= 1;
    const figures = run.every(digits);
    const own = figures ? run.slice(last) : run;
    const value = Number(own.map(at).join(""));
    // « 15000 » alone, or before a word that says nothing; « 12000 BTU » is the product's.
    const alone = after === "" || held.has(end) || nothing(end);
    const price =
      own.some((each) => MONEY.has(at(each))) || MONEY.has(after) || own.length > 1 || (alone && value >= 1000);
    const count = [COUNTED, HOLDERS].some((each) => each.has(singular(after))) || COUNTED.has(beside(place, place - 1));
    // « 3310 » is a model's: a price here goes by 25 F.
    const nameless = figures ? price && !(own.length === 1 && value % 25 !== 0 && !MONEY.has(after)) : price;
    const measured = MEASURES.has(singular(after)) && !held.has(end);
    // « Pour 5 personnes », not « matelas 2 personnes ».
    if (beside(place, place - 1) === "pour" && singular(after) === "personne") {
      place = end;
      continue;
    }
    if (figures) run.slice(0, last).forEach(keep);
    if (measured || !(nameless || count)) own.forEach(keep);
    if (measured) keep(end);
    place = end - 1;
  }
  if (start !== undefined) {
    let before = start - 1;
    if (BETWEEN.has(beside(start, before)) && JOINS.has(beside(start, before - 1))) before -= 1;
    while (JOINS.has(beside(start, before))) before -= 1;
    if (before >= from && beside(start, before) !== "" && !counted(before) && !nothing(before)) keep(before);
  }
  return [...left].sort((one, other) => one - other);
}

/**
 * The places of several sizes of a pack, none of them held, of which any will do: « de 5 à 10 kg », « 25 kg ou 50 kg », « entre 5 et 10
 * litres ». Each pack shown says its own. Never a detail before a size (« 5 % à 25 kg »), nor what a fridge holds.
 */
function sizesNamed(text: string, words: readonly Word[], held: ReadonlySet<number>): readonly number[] {
  const at = (place: number) => words[place]?.text ?? "";
  const unit = (place: number) => (PACKED.has(singular(at(place))) ? singular(at(place)) : undefined);
  const figures = (place: number) => /^\d+$/u.test(at(place)) && Number(at(place)) <= 100;
  return [...words.keys()].flatMap((second) => {
    const its = unit(second + 1);
    if (!figures(second) || its === undefined) return [];
    const link = at(second - 1) === "de" ? second - 2 : second - 1;
    const first = unit(link - 1) === its ? link - 2 : link - 1;
    const said = first === link - 2 || at(first - 1) === "de" || at(first - 1) === "entre";
    const places = Array.from({ length: Math.max(0, second + 2 - first) }, (_, each) => first + each);
    const together = places.every((place) => words[place]?.clause === words[second]?.clause && !held.has(place));
    if (!["a", "ou", "et"].includes(at(link)) || !figures(first) || !said || !together) return [];
    return new RegExp(`${at(first)}\\s*%`, "u").test(text) ? [] : places;
  });
}

/**
 * The places that name another product beside the one called, to the end of their clause: « et de l'huile », « et aussi
 * huile d'arachide 5 litres ». One of `kinds` alone, never « et du parfumé », nor the same again (« et du riz parfumé »).
 */
function anotherNamed(
  words: readonly Word[],
  called: readonly number[],
  kinds: ReadonlySet<string>,
): readonly number[] {
  const at = (place: number) => words[place]?.text ?? "";
  const again = new Set(called.map((place) => singular(at(place))));
  if (called.length === 0) return [];
  return [...words.keys()].flatMap((et) => {
    if (at(et) !== "et" || et < Math.max(...called)) return [];
    let named = et + 1;
    if (at(named) === "aussi") named += 1;
    if (at(named) === "de" && (at(named + 1) === "l" || at(named + 1) === "la")) named += 2;
    else if (ANOTHER.has(at(named))) named += 1;
    if (named === et + 1 || !kinds.has(singular(at(named)))) return [];
    const places = [...words.keys()].filter((place) => place >= et && words[place]?.clause === words[et]?.clause);
    return places.some((place) => again.has(singular(at(place)))) ? [] : places;
  });
}

/** The places of the words that name where: « Gounghin », « Zone du Bois », a capital after « à » or another of them. */
function placesNamed(text: string, words: readonly Word[]): ReadonlySet<number> {
  const named = new Set<number>();
  for (const [place, { clause }] of words.entries()) {
    const [before, second] = [words[place - 1], words[place - 2]];
    if (before?.clause !== clause) continue;
    const follows = named.has(LINKS.has(before.text) && second?.clause === clause ? place - 2 : place - 1);
    // Written « Gounghin »: never « LED », nor « XL ».
    if ((follows || TOWARDS.has(before.text)) && /^\p{Lu}\p{Ll}/u.test(writtenAt(text, [place]))) named.add(place);
  }
  return named;
}
