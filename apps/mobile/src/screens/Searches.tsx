// B08 · Recherches before the first request (spec §22's first-use empty state): what the tab will
// hold, said once. Built from the components; for the next handoff to draw.
import { tb } from "../copy/index.ts";
import { StatusCard } from "../ui/Card.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Txt } from "../ui/Txt.tsx";

export function Searches() {
  return (
    <Screen testID="searches" tabbed>
      <Txt variant="title">{tb("searches.title")}</Txt>
      <StatusCard icon="search" title={tb("searches.emptyTitle")}>
        <Txt>{tb("searches.emptyBody")}</Txt>
      </StatusCard>
    </Screen>
  );
}
