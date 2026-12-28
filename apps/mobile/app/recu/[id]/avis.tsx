// B24 · « Mon avis »: the review of a purchase handed over (src/screens/Receipt.tsx,
// src/requests/ReceiptFlow.tsx; docs/plans/simple-reservation.md).
import { ownPage } from "../../../src/nav/OwnPage.tsx";
import { ReviewScreen } from "../../../src/requests/ReceiptFlow.tsx";

export default ownPage(ReviewScreen, "/moi");
