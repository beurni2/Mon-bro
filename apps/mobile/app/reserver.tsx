// B22 · Vérifier ma réservation: reserving one offer, with Prix modifié and Rupture de stock
// (src/screens/Reservation.tsx, src/requests/ReserveFlow.tsx; docs/plans/stage-2-app-reservations.md, 7a).
import { ownPage } from "../src/nav/OwnPage.tsx";
import { ReserveScreen } from "../src/requests/ReserveFlow.tsx";

export default ownPage(ReserveScreen, "/recherches");
