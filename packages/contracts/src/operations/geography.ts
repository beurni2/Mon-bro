// Stage 1's geography reads (spec §2, §28; T17, T19). Guests read them too.
import Type from "typebox";

import { id } from "../common.ts";
import type { Operation } from "../operation.ts";
import { LocalityList, ZoneList } from "../schemas/geography.ts";

export const GEOGRAPHY_OPERATIONS: Operation[] = [
  {
    id: "listLocalities",
    method: "get",
    path: "/v1/localities",
    summary: "List the localities",
    description: "Every locality, active or not, so the app can explain one that isn't open yet (ux §04; B03). Public.",
    public: true,
    ok: { status: 200, json: LocalityList },
  },
  {
    id: "listZones",
    method: "get",
    path: "/v1/zones",
    summary: "List a locality's active zones",
    description:
      "The zones someone can choose in a locality, with the geography's version (spec §28). An unknown or inactive locality answers LOCALITY_NOT_ACTIVE. Public: a guest chooses temporary zones (T19).",
    public: true,
    query: Type.Object({ locality_id: id("The locality.") }),
    ok: { status: 200, json: ZoneList },
    errors: ["LOCALITY_NOT_ACTIVE"],
  },
];
