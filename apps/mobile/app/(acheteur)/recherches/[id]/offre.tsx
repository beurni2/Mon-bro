// B09 · Offre privée: one offer of a request's, by its state (src/screens/Compare.tsx,
// src/requests/CompareFlow.tsx; docs/plans/stage-2-app-offers.md, part 6b).
import { ownPage } from "../../../../src/nav/OwnPage.tsx";
import { TheirOfferScreen } from "../../../../src/requests/CompareFlow.tsx";

export default ownPage(TheirOfferScreen, "/recherches");
