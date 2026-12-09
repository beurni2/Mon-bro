// B08 · Recherches (src/screens/Searches.tsx), with the buyer's zones under its empty state.
import { useBuyerScope } from "../../src/prefs/scope.ts";
import { Searches } from "../../src/screens/Searches.tsx";

export default function Recherches() {
  const { zones } = useBuyerScope();
  return <Searches zones={zones} />;
}
