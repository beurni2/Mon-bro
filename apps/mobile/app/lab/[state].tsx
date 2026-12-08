// A Lab state at monbro://lab/<id>, wrapped in the element the `app` workflow waits for,
// `lab-ready-<id>` (docs/JOURNAL.md 0.2, "Building without a Mac").
import { Redirect, useLocalSearchParams } from "expo-router";
import { View } from "react-native";

import { ts } from "../../src/copy/index.ts";
import { LAB_ENABLED, stateOf } from "../../src/lab/registry.tsx";
import { Txt } from "../../src/ui/Txt.tsx";

export default function LabState() {
  const { state } = useLocalSearchParams<{ state: string }>();
  if (!LAB_ENABLED) return <Redirect href="/" />;
  const render = stateOf(state);
  return (
    <View testID={render ? `lab-ready-${state}` : undefined} style={{ flex: 1 }}>
      {render ? render() : <Txt>{ts("lab.missing", { id: state })}</Txt>}
    </View>
  );
}
