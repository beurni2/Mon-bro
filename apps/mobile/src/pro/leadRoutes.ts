// The routes inside Espace Pro's Accueil (app/pro/accueil/) around a request, for the flows that go from one to another:
// src/pro/LeadsFlow.tsx, src/pro/OffersFlow.tsx, src/pro/ThreadFlow.tsx and src/pro/AskedFlow.tsx.
/** Accueil, where the requests are. */
export const LEADS = "/pro/accueil";
/** One lead: M06's form on it while the branch may answer, else what became of it. */
export const LEAD = "/pro/accueil/demande";
/** The revision of the branch's offer on a lead (`?demande=&offre=`). */
export const REVISE_FROM_LEAD = "/pro/accueil/offre";
/** The branch's offer on a lead. */
export const OFFER_FROM_LEAD = "/pro/accueil/mon-offre";
/** M06 / Conversation about it: by the branch's offer (`?id=`), or by the lead before any
 * offer (`?demande=`; part 6d, part 3). */
export const THREAD_FROM_LEAD = "/pro/accueil/conversation";
/** M09: one pack whose price is asked for (`?id=` its variant), and its price published for everyone. */
export const ASKED = "/pro/accueil/prix";
export const PUBLISH = "/pro/accueil/publier";
/** M23: one Plan d'achat the branch could answer (`?id=`; src/pro/WantedFlow.tsx). */
export const WANTED = "/pro/accueil/plan-d-achat";
/** « Mes réponses »: the branch's offers. */
export const ANSWERS = "/pro/accueil/reponses";
