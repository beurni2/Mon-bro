// Geography: country → locality → zone → physical branch (spec §2, §28; T17). A zone is where
// someone shops; a branch is where they collect. Guests read localities and zones too (T19).
import Type from "typebox";

import { id, version } from "../common.ts";
import { named } from "../registry.ts";

export const Locality = named(
  "Locality",
  "A city or a town. An inactive one is listed so the app can explain it isn't open yet (ux §04).",
  Type.Object({
    id: id(),
    name: Type.String(),
    country_code: Type.Literal("BF", { description: "Burkina Faso, the only country in V1." }),
    time_zone: Type.Literal("Africa/Ouagadougou", { description: "Branch time, for every date shown (T48)." }),
    active: Type.Boolean({ description: "Open on Mon Bro: zones can be chosen and branches can trade." }),
  }),
);

export const LocalityList = named(
  "LocalityList",
  "Every locality, active first, then by name.",
  Type.Object({ items: Type.Array(Locality) }),
);

export const Zone = named(
  "Zone",
  "A zone someone can choose (spec §2).",
  Type.Object({ id: id(), locality_id: id(), name: Type.String() }),
);

export const ZoneList = named(
  "ZoneList",
  "A locality's active zones, by name, with the geography's version (spec §28).",
  Type.Object({
    locality_id: id(),
    geography_version: version("The geography's version: it changes with every change Studio makes (S01)."),
    items: Type.Array(Zone),
  }),
);
