// « Ma réservation » (B22, B23): one of the buyer's reservations by its state, its pickup code once checked,
// and "Annuler ma réservation" (src/screens/Reservation.tsx, src/requests/ReservationFlow.tsx;
// docs/plans/simple-reservation.md).
import { ownPage } from "../../src/nav/OwnPage.tsx";
import { ReservationScreen } from "../../src/requests/ReservationFlow.tsx";

export default ownPage(ReservationScreen, "/moi");
