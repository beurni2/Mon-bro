// Where a branch is and when it opens, in as few lines as it takes: the address beside its pin with its landmark, the
// week beside the clock. A reservation's card (B22, B23) and the shop's page (B31) draw it alike.
import { StyleSheet, useWindowDimensions, View } from "react-native";

import { Icon, type IconName } from "../ui/Icon.tsx";
import { color, type } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";

/** The height of a line of body text. */
const LINE = type.body.lineHeight;

function Lines({ icon, lines, id }: { icon: IconName; lines: readonly string[]; id: string }) {
  // The pictogram level with the first line, whatever the text's size.
  const line = Math.round(LINE * useWindowDimensions().fontScale);
  return (
    <View style={styles.row}>
      <View style={[styles.icon, { height: line }]}>
        <Icon name={icon} color={color.forest} />
      </View>
      <View style={styles.words}>
        {lines.map((line, index) => (
          <Txt key={line} variant={index === 0 ? "body" : "sub"} testID={`${id}-${String(index)}`}>
            {line}
            <Room />
          </Txt>
        ))}
      </View>
    </View>
  );
}

export function Whereabouts({
  address,
  landmark,
  before = null,
  hours,
  id,
}: {
  /** Null: nothing is said of it. */
  address: string | null;
  /** Nothing is said of one the shop hasn't given. */
  landmark: string | null;
  /** The address it had, for who still goes there (FQ176). */
  before?: string | null | undefined;
  /** « Lundi–samedi · 8 h–18 h », « Dimanche · fermé »; empty when the shop gave none. */
  hours: readonly string[];
  id: string;
}) {
  const where = [address, landmark, before].filter((line) => line !== null);
  return (
    <>
      {where.length > 0 ? <Lines icon="pin" lines={where} id={`${id}-address`} /> : null}
      {hours.length > 0 ? <Lines icon="clock" lines={hours} id={`${id}-hours`} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  icon: { justifyContent: "center" },
  words: { flex: 1, gap: 2 },
});
