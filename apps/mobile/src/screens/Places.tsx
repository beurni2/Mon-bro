// The city and its zones as a buyer chooses them, shared by B03 (steps 1 and 2), Mes préférences and
// a guest's zones on the phone. The city: its field with the pin, which opens the list of cities
// below it, one choice each (sheet 08's single choice), an inactive one with "Localité non
// desservie" under its name; focus goes back to the field once the list closes (T51). The zones:
// the search, then the city's open zones as boxes (sheet 05), or "Aucune zone trouvée" with the way
// to clear the search. Built from the components; each screen's own frame says where they sit.
import { type ComponentRef, useEffect, useRef } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { Card } from "../ui/Card.tsx";
import { CheckRow, RadioRow } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { SearchField } from "../ui/TextField.tsx";
import { color, radius, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";

export type Place = { id: string; name: string };
export type City = Place & { active: boolean };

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
  /** The testIDs' prefix: `<id>-city`, `<id>-cities`, `<id>-city-<city>`. */
  id: string;
};

export function CityPicker({ cities, city, open, onOpen, onCity, error, hint, busy, id }: CityPickerProps) {
  const field = useRef<ComponentRef<typeof Pressable>>(null);
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open && field.current) AccessibilityInfo.sendAccessibilityEvent(field.current, "focus");
    wasOpen.current = open;
  }, [open]);
  return (
    <View style={styles.stack}>
      <Txt variant="strong">{tb("prefs.cityLabel")}</Txt>
      <Pressable
        ref={field}
        onPress={cities && !busy ? onOpen : undefined}
        accessibilityRole="button"
        accessibilityLabel={tb("prefs.cityField", { city: city?.name ?? tb("prefs.cityNone") })}
        accessibilityState={{ expanded: open, disabled: !cities || busy }}
        testID={`${id}-city`}
        style={[styles.field, error ? styles.invalid : null]}
      >
        <Icon name="pin" color={color.ink} />
        <Txt tone={city ? "ink" : "secondary"} style={styles.grow}>
          {cities ? (city?.name ?? tb("prefs.cityNone")) : tb("prefs.loading")}
        </Txt>
      </Pressable>
      {open && cities ? (
        <View accessibilityRole="radiogroup" accessibilityLabel={tb("prefs.cityLabel")} testID={`${id}-cities`}>
          {cities.map((one) => (
            <RadioRow
              key={one.id}
              label={one.name}
              line={one.active ? undefined : tb("prefs.cityInactive")}
              checked={city?.id === one.id}
              onPress={() => {
                onCity(one);
              }}
              testID={`${id}-city-${one.id}`}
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
  search: string;
  onSearch: (text: string) => void;
  /** A read failed: its panel says so, so no "Chargement…" line. */
  stopped: boolean;
  /** The testIDs' prefix: `<id>-zones-search`, `<id>-zone-<zone>`, `<id>-zones-not-found`. */
  id: string;
};

export function ZoneBoxes({ zones, shown, selected, onToggle, search, onSearch, stopped, id }: ZoneBoxesProps) {
  return (
    <>
      <SearchField label={tb("prefs.zonesSearch")} value={search} onChange={onSearch} testID={`${id}-zones-search`} />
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
        <View>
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

const styles = StyleSheet.create({
  stack: { gap: 8 },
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
