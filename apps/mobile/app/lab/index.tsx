// The Lab's list of states, for a developer at monbro://lab.
import { Redirect, useRouter } from "expo-router";

import { ts } from "../../src/copy/index.ts";
import { LAB_ENABLED, STATES } from "../../src/lab/registry.tsx";
import { Link } from "../../src/ui/Link.tsx";
import { Screen } from "../../src/ui/Screen.tsx";
import { Txt } from "../../src/ui/Txt.tsx";

export default function Lab() {
  const router = useRouter();
  if (!LAB_ENABLED) return <Redirect href="/" />;
  return (
    <Screen title={ts("lab.title")}>
      <Txt variant="sub">{ts("lab.lead")}</Txt>
      {STATES.map((s) => (
        <Link
          key={s.id}
          label={ts("lab.open", { id: s.id })}
          onPress={() => {
            router.push(`/lab/${s.id}`);
          }}
        />
      ))}
    </Screen>
  );
}
