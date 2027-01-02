// The city and its zones as a buyer chooses them, shared by B03 (steps 1 and 2), Mes préférences and
// a guest's zones on the phone. The city: its field with the pin, which opens the list of cities
// below it, one choice each (sheet 08's single choice), an inactive one with "Localité non
// desservie" under its name; focus goes back to the field once the list closes (T51). Handoff 4's
// part 5 draws it in Mes préférences and a guest's zones as an outlined button, the pin and the
// city's name centred (F24, F26: `look="button"`). The zones: the search as a field under its label
// (part 3's F18, part 4's F16, part 5's F23, F24, F26), then the city's open zones as boxes
// (sheet 05), or "Aucune zone trouvée" with the way to clear the search.
// Espace Pro's M01 / Première boutique uses the same picker for its city and its one zone, in its
// own words (`words`).
import { type ComponentRef, useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { selectedLine } from "../prefs/words.ts";
import { useFocusOnClose } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { CheckRow, RadioRow } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, hairline, radius, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";

export type Place = { id: string; name: string };
export type City = Place & { active: boolean };

/** The picker's words: the buyer's by default. */
export type PickerWords = {
  label: string;
  /** What a screen reader says for the field, with the choice's name. */
  field: (name: string) => string;
  none: string;
  loading: string;
  inactive: string;
};

const buyerWords = (): PickerWords => ({
  label: tb("prefs.cityLabel"),
  field: (city) => tb("prefs.cityField", { city }),
  none: tb("prefs.cityNone"),
  loading: tb("prefs.loading"),
  inactive: tb("prefs.cityInactive"),
});

export type CityPickerProps = {
  /** The cities to choose from; null while they're being read. */
  cities: readonly City[] | null;
  city: City | null;
  open: boolean;
  onOpen: () => void;
  onCity: (city: City) => void;
  /** Said under the field in place of its hint. */
  error?: string | undefined;
  /** What the field's hint says; none, no hint. */
  hint?: string | undefined;
  /** A save is under way: the field waits for its answer. */
  busy: boolean;
  /** The cities' read failed or waits for a connection: its panel says so, so no "Chargement…". */
  stopped?: boolean | undefined;
  /** The testIDs' prefix: `<id>-city`, `<id>-cities`, `<id>-city-<city>`. */
  id: string;
  words?: PickerWords | undefined;
  /** The testIDs' kind: "city" by default (`<id>-<kind>`, `<id>-<kind>-<place>`, and the list's
   * `<id>-cities` or `<id>-<kind>s`). */
  kind?: string | undefined;
  /** "field" (B03's step 1, M01: the default) or "button" (handoff 4's part 5, F24 and F26). */
  look?: "field" | "button" | undefined;
};

export function CityPicker({
  cities,
  city,
  open,
  onOpen,
  onCity,
  error,
  hint,
  busy,
  stopped,
  id,
  words,
  kind,
  look = "field",
}: CityPickerProps) {
  const field = useRef<ComponentRef<typeof Pressable>>(null);
  useFocusOnClose(open, field);
  const say = words ?? buyerWords();
  const name = kind ?? "city";
  const chosen = city?.name ?? (cities || stopped ? say.none : say.loading);
  const spoken = say.field(city?.name ?? say.none);
  return (
    <View style={styles.stack}>
      <Txt variant="strong">{say.label}</Txt>
      {look === "button" ? (
        <Button
          ref={field}
          kind="secondary"
          icon="pin"
          label={chosen}
          spoken={spoken}
          expanded={open}
          invalid={Boolean(error)}
          disabled={!cities || busy}
          onPress={onOpen}
          testID={`${id}-${name}`}
        />
      ) : (
        <Pressable
          ref={field}
          onPress={cities && !busy ? onOpen : undefined}
          accessibilityRole="button"
          accessibilityLabel={spoken}
          accessibilityState={{ expanded: open, disabled: !cities || busy }}
          testID={`${id}-${name}`}
          style={[styles.field, error ? styles.invalid : null]}
        >
          <Icon name="pin" color={color.ink} />
          <Txt tone={city ? "ink" : "secondary"} style={styles.grow}>
            {chosen}
          </Txt>
        </Pressable>
      )}
      {open && cities ? (
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={say.label}
          testID={name === "city" ? `${id}-cities` : `${id}-${name}s`}
        >
          {cities.map((one) => (
            <RadioRow
              key={one.id}
              label={one.name}
              line={one.active ? undefined : say.inactive}
              checked={city?.id === one.id}
              onPress={() => {
                onCity(one);
              }}
              testID={`${id}-${name}-${one.id}`}
            />
          ))}
        </View>
      ) : null}
      {error ? (
        <Txt variant="sub" tone="critical">
          {error}
        </Txt>
      ) : hint ? (
        <Txt variant="sub">{hint}</Txt>
      ) : null}
    </View>
  );
}

export type ZoneBoxesProps = {
  /** The city's open zones; null while they're being read. */
  zones: readonly Place[] | null;
  /** The zones the search leaves shown. */
  shown: readonly Place[];
  selected: readonly string[];
  onToggle: (zoneId: string) => void;
  /** Ticks every zone of the city, or none once all are: with it, the count stands over the list (Mes zones). */
  onAll?: (() => void) | undefined;
  search: string;
  onSearch: (text: string) => void;
  /** The zones' read failed or waits for a connection: its panel says so, so no "Chargement…" line,
   * and the search is held, dashed, with no zone to search (part 5's F23). */
  stopped: boolean;
  /** The testIDs' prefix: `<id>-zones-search`, `<id>-zone-<zone>`, `<id>-zones-not-found`. */
  id: string;
  /** The zones' list in a card of its own under the field (handoff 4's part 4 F16). */
  listInCard?: boolean | undefined;
};

export function ZoneBoxes({
  zones,
  shown,
  selected,
  onToggle,
  onAll,
  search,
  onSearch,
  stopped,
  id,
  listInCard,
}: ZoneBoxesProps) {
  return (
    <>
      <TextField
        label={tb("prefs.zonesSearch")}
        placeholder={tb("prefs.zonesSearch")}
        value={search}
        onChange={onSearch}
        autoCapitalize="sentences"
        autoCorrect={false}
        returnKeyType="search"
        held={zones === null && stopped}
        testID={`${id}-zones-search`}
      />
      {onAll ? (
        <SelectedLine
          count={selected.length}
          read={zones !== null}
          all={zones !== null && selected.length === zones.length}
          // One zone needs no shortcut, and under a search it's not clear which zones « tout » means.
          onAll={zones !== null && zones.length > 1 && search.trim() === "" ? onAll : undefined}
          id={id}
        />
      ) : null}
      {zones === null ? (
        stopped ? null : (
          <Txt variant="sub">{tb("prefs.loading")}</Txt>
        )
      ) : shown.length === 0 && search.trim() !== "" ? (
        <Card testID={`${id}-zones-not-found`}>
          <Txt variant="strong">{tb("prefs.zonesNotFound")}</Txt>
          <Txt variant="sub">{tb("prefs.zonesNotFoundBody")}</Txt>
          <Link
            label={tb("prefs.zonesClear")}
            chevron
            role="button"
            onPress={() => {
              onSearch("");
            }}
            testID={`${id}-zones-clear`}
          />
        </Card>
      ) : (
        <View style={listInCard ? styles.listCard : undefined} testID={listInCard ? `${id}-zones-list` : undefined}>
          {shown.map((zone) => (
            <CheckRow
              key={zone.id}
              label={zone.name}
              checked={selected.includes(zone.id)}
              onPress={() => {
                onToggle(zone.id);
              }}
              testID={`${id}-zone-${zone.id}`}
            />
          ))}
        </View>
      )}
    </>
  );
}

/** « 12 zones sélectionnées », said again to a screen reader as the boxes change, and « Tout sélectionner ». */
export function SelectedLine({
  count,
  read,
  all,
  onAll,
  id,
}: {
  count: number;
  /** The zones are there to choose: none chosen is said. */
  read: boolean;
  all: boolean;
  onAll: (() => void) | undefined;
  id: string;
}) {
  const words = selectedLine(count) ?? (read ? tb("prefs.zonesZero") : null);
  if (!words) return null;
  return (
    <View style={styles.line}>
      <Txt variant="fine" accessibilityLiveRegion="polite">
        {words}
      </Txt>
      {onAll ? (
        <Link
          label={tb(all ? "prefs.zonesNoneAll" : "prefs.zonesAll")}
          role="button"
          onPress={onAll}
          testID={`${id}-zones-all`}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  line: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: 12,
  },
  listCard: {
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: radius.card,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  field: {
    minHeight: touch,
    borderWidth: 1,
    borderColor: color.control,
    borderRadius: radius.control,
    backgroundColor: color.surface,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  invalid: { borderWidth: 2, borderColor: color.critical },
  grow: { flex: 1, minWidth: 0 },
});
