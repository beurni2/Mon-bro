// The Lab's own words (strings/shared.lab.json; ADR-028), apart from the app's so that a production
// build, which leaves the Lab out (metro.config.js), leaves them out too.
import lab from "../../strings/shared.lab.json";
import { fill, lookup, type Leaves, type Vars } from "../copy/index.ts";

export type LabKey = Leaves<typeof lab>;

export const tl = (key: LabKey, vars?: Vars) => fill(lookup(lab, key), vars);
