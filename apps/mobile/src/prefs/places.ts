// A city and its zones as Mes préférences and a guest's zones choose them: the active cities
// (`GET /v1/localities`; an inactive city can't be chosen here, unlike B03's step 1, which explains
// it), the chosen city's open zones (`GET /v1/zones`), the zones ticked, the search. It starts from
// the choices as saved; another city starts with no zone ticked, and the saved city again with its
// saved zones. A zone that closed since it was chosen is left out of `chosen`, so it's never sent.
// Mes préférences reads the lists only once its zones are open for changes (`reading`).
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { localitiesQuery, zonesQuery } from "../api/profile.ts";
import type { City, Place } from "../screens/Places.tsx";
import { isRule } from "./save.ts";
import { matches } from "./search.ts";

export type Start = { city: Place | null; zones: readonly Place[] };

export function usePlaces(start: Start, reading = true) {
  const send = useApi();
  const cities = useQuery({ queryKey: keys.localities(), queryFn: localitiesQuery(send), enabled: reading });
  const active: readonly City[] | null = cities.data?.data.items.filter((one) => one.active) ?? null;
  const [picked, setPicked] = useState<Place | null>(null);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[] | null>(null);
  const [search, setSearch] = useState("");

  /** The city chosen: the one picked, else the saved one, else the only active city. */
  const city = picked ?? start.city ?? (active?.length === 1 ? active[0] : undefined) ?? null;
  const startIds = start.zones.map((zone) => zone.id);
  const ticked = selected ?? (city?.id === start.city?.id ? startIds : []);

  const zones = useQuery({
    queryKey: keys.zones(city?.id ?? ""),
    queryFn: zonesQuery(send, city?.id ?? ""),
    enabled: reading && city !== null,
  });
  const zoneList: readonly Place[] | null = zones.data?.data.items ?? null;
  const openIds = zoneList ? new Set(zoneList.map((zone) => zone.id)) : null;
  const chosenIds = openIds ? ticked.filter((id) => openIds.has(id)) : ticked;
  /** The zones ticked that are still open, with their names. */
  const chosen: Place[] = chosenIds.flatMap((id) => {
    const zone = zoneList?.find((one) => one.id === id) ?? start.zones.find((one) => one.id === id);
    return zone ? [{ id: zone.id, name: zone.name }] : [];
  });
  const shown = zoneList ? zoneList.filter((zone) => matches(zone.name, search)) : [];
  /** The city closed since it was listed, or has no open zone. */
  const cityClosed = isRule(zones.error, "LOCALITY_NOT_ACTIVE") || zoneList?.length === 0;

  return {
    cities,
    active,
    city,
    open,
    toggleOpen: () => {
      setOpen((now) => !now);
    },
    pickCity: (one: Place) => {
      setOpen(false);
      if (one.id === city?.id) return;
      setPicked(one);
      setSearch("");
      setSelected(one.id === start.city?.id ? startIds : []);
    },
    zones,
    zoneList,
    ticked,
    chosen,
    shown,
    cityClosed,
    toggle: (id: string) => {
      setSelected(ticked.includes(id) ? ticked.filter((one) => one !== id) : [...ticked, id]);
    },
    /** Every open zone of the city, or none once all are ticked. */
    toggleAll: () => {
      if (zoneList) setSelected(chosen.length === zoneList.length ? [] : zoneList.map((zone) => zone.id));
    },
    search,
    setSearch,
    /** Back to the choices as saved. */
    reset: () => {
      setPicked(null);
      setSelected(null);
      setSearch("");
      setOpen(false);
    },
  };
}

export type Places = ReturnType<typeof usePlaces>;
