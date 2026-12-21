// A Lab state at monbro://lab/<id>, wrapped in the element the `app` workflow waits for,
// `lab-ready-<id>` (docs/JOURNAL.md 0.2, "Building without a Mac"), and in the Lab's own cache,
// seeded with the fixtures and never reaching the network (src/lab/LabData.tsx). The mark appears
// after the state's first effects, once nothing in it holds the mark (`InLab`, src/ui/Screen.tsx):
// a "-bas" body holds it until it has stopped changing height. A hold taken later, by a body that
// mounts after the first render, can't take back a mark already seen: the Lab's fixtures are
// seeded, so its bodies mount at once. The wrapper stays a native view (`collapsable={false}`), so
// the mark appearing changes one property and moves nothing. Each id renders afresh, with its own
// cache and holds, however the link reached it.
import { Redirect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { tl } from "../../src/lab/copy.ts";
import { LabData } from "../../src/lab/LabData.tsx";
import { LAB_ENABLED, stateOf } from "../../src/lab/registry.tsx";
import { InLab, LabMark } from "../../src/ui/Screen.tsx";
import { Txt } from "../../src/ui/Txt.tsx";

export default function LabState() {
  const { state } = useLocalSearchParams<{ state: string }>();
  if (!LAB_ENABLED) return <Redirect href="/" />;
  return <Opened key={state} state={state} />;
}

function Opened({ state }: { state: string }) {
  const holds = useRef(0);
  const [ready, setReady] = useState(false);
  const hold = useCallback(() => {
    holds.current += 1;
    setReady(false);
    let held = true;
    return () => {
      if (!held) return;
      held = false;
      holds.current -= 1;
      if (holds.current === 0) setReady(true);
    };
  }, []);
  // React runs the children's effects first, where a body takes its hold.
  useEffect(() => {
    if (holds.current === 0) setReady(true);
  }, []);
  const render = stateOf(state);
  const mark = render && ready ? `lab-ready-${state}` : undefined;
  // A sheet over the state (src/ui/Sheet.tsx) is a window of its own, and carries the mark too.
  return (
    <View testID={mark} collapsable={false} style={{ flex: 1 }}>
      <InLab.Provider value={hold}>
        <LabMark.Provider value={mark}>
          <LabData>{render ? render() : <Txt>{tl("lab.missing", { id: state })}</Txt>}</LabData>
        </LabMark.Provider>
      </InLab.Provider>
    </View>
  );
}
