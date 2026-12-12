// The ways into Trouve-moi ça from outside it: Home's search field and "Trouve-moi ça", and B08's
// "Créer une recherche" (T66, FQ52; docs/plans/stage-2-app-requests.md, part 4c). B05, or, with a
// request composed and kept on this phone, B06's "Reprends ta recherche" first (`reprendre=1`, F07).
import { useRouter } from "expo-router";

import { useFindDraft } from "./draft.ts";

export function useOpenFind(): () => void {
  const router = useRouter();
  const { draft } = useFindDraft();
  return () => {
    if (draft?.chosen && draft.terms) router.push({ pathname: "/trouve-moi-ca/composer", params: { reprendre: "1" } });
    else router.push("/trouve-moi-ca");
  };
}
