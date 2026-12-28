// B24 · « Mon reçu »: a purchase handed over (src/screens/Receipt.tsx, src/requests/ReceiptFlow.tsx;
// docs/plans/simple-reservation.md).
import { ownPage } from "../../../src/nav/OwnPage.tsx";
import { ReceiptScreen } from "../../../src/requests/ReceiptFlow.tsx";

export default ownPage(ReceiptScreen, "/moi");
