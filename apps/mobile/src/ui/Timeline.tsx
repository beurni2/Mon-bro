// A history in steps, the oldest first, as B30 draws it (handoff 3's part 1 F53 to F55): each step's
// circle, forest with the check once done, or outlined with the clock for the one under way, joined
// by a line; beside it, when, what, and its words. The circle never says it alone (T49): a screen
// reader hears « Étape terminée » or « Étape en cours » with the step's title.
import { StyleSheet, View } from "react-native";

import { aloud } from "./aloud.ts";
import { Icon } from "./Icon.tsx";
import { color } from "./theme.ts";
import { Txt } from "./Txt.tsx";

export type TimelineStep = {
  when: { text: string; spoken: string };
  title: string;
  lines: readonly string[];
  /** Whether it's done, or the step under way. */
  done: boolean;
};

export function Timeline({
  steps,
  words,
  testID,
}: {
  steps: readonly TimelineStep[];
  /** What a screen reader hears for the circle. */
  words: { done: string; now: string };
  testID: string;
}) {
  return (
    <View testID={testID}>
      {steps.map((step, index) => {
        const last = index === steps.length - 1;
        return (
          <View
            key={index}
            style={styles.step}
            accessible
            accessibilityLabel={aloud(
              [`${step.title}, ${step.done ? words.done : words.now}`, step.when.spoken, ...step.lines].join(". "),
            )}
            testID={`${testID}-${String(index)}`}
          >
            <View style={styles.rail}>
              <View style={[styles.circle, step.done && styles.done]}>
                <Icon name={step.done ? "check" : "clock"} size={16} color={step.done ? color.cream : color.forest} />
              </View>
              {last ? null : <View style={styles.line} />}
            </View>
            <View style={[styles.words, !last && styles.apart]}>
              <Txt variant="sub">{step.when.text}</Txt>
              <Txt variant="strong">{step.title}</Txt>
              {step.lines.map((line, at) => (
                <Txt key={at} variant="sub">
                  {line}
                </Txt>
              ))}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: "row", gap: 12 },
  rail: { alignItems: "center" },
  circle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: color.forest,
    backgroundColor: color.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  done: { backgroundColor: color.forest },
  line: { flex: 1, width: 1, backgroundColor: color.control },
  words: { flex: 1, minWidth: 0, gap: 4 },
  apart: { paddingBottom: 16 },
});
