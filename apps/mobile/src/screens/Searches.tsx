// B08 / Aucune recherche, from handoff 2's F06: Recherches before the first request (spec §22's
// first-use empty state), saying where the buyer's searches and the shops' answers will appear,
// with the buyer's zones under it once B03 gives them (the Lab shows Ben's). Trouve-moi ça joins in
// Stage 2.
import { tb } from "../copy/index.ts";
import { StatusCard } from "../ui/Card.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Txt } from "../ui/Txt.tsx";

export function Searches({ zones }: { zones?: readonly string[] | undefined }) {
  return (
    <Screen testID="searches" tabbed>
      <Txt variant="title">{tb("searches.title")}</Txt>
      <StatusCard icon="search" title={tb("searches.emptyTitle")}>
        <Txt>{tb("searches.emptyBody")}</Txt>
        {zones && zones.length > 0 ? <Txt variant="sub">{zones.join(" · ")}</Txt> : null}
      </StatusCard>
    </Screen>
  );
}
