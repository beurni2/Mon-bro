// A Lab state at monbro://lab/<id>, wrapped in the element the `app` workflow waits for,
// `lab-ready-<id>` (docs/JOURNAL.md 0.2, "Building without a Mac"), and in the Lab's own cache,
// seeded with the fixtures and never reaching the network (src/lab/LabData.tsx).
import { Redirect, useLocalSearchParams } from "expo-router";
import { View } from "react-native";

import { tl } from "../../src/lab/copy.ts";
import { LabData } from "../../src/lab/LabData.tsx";
import { LAB_ENABLED, stateOf } from "../../src/lab/registry.tsx";
import { Txt } from "../../src/ui/Txt.tsx";

export default function LabState() {
  const { state } = useLocalSearchParams<{ state: string }>();
  if (!LAB_ENABLED) return <Redirect href="/" />;
  const render = stateOf(state);
  return (
    <View testID={render ? `lab-ready-${state}` : undefined} style={{ flex: 1 }}>
      <LabData>{render ? render() : <Txt>{tl("lab.missing", { id: state })}</Txt>}</LabData>
    </View>
  );
}
