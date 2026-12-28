// B09 · Conversation privée: the buyer's private thread with an offer's branch (`?offre=`), opened
// from the offer (src/requests/ThreadFlow.tsx, src/screens/Thread.tsx; docs/plans/stage-2-app-offers.md,
// part 6c), or with a branch by the thread itself (`?fil=`), opened from the request's conversations
// on B08 (part 6d, part 2).
import { ownPage } from "../../../../src/nav/OwnPage.tsx";
import { BuyerThreadScreen } from "../../../../src/requests/ThreadFlow.tsx";

export default ownPage(BuyerThreadScreen, "/recherches");
