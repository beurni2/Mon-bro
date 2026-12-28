// B08 · Ajouter des zones: zones added to a published request (src/screens/Manage.tsx,
// src/requests/ManageFlow.tsx; docs/plans/stage-2-app-requests.md, part 4e).
import { ownPage } from "../../../../src/nav/OwnPage.tsx";
import { AddZonesScreen } from "../../../../src/requests/ManageFlow.tsx";

export default ownPage(AddZonesScreen, "/recherches");
