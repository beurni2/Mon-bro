// The Lab's data (src/lab/LabData.tsx): every Lab state renders from the fixtures, through the same
// queries the screens use, and never reaches the network or the phone's storage.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQuery } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { keys } from "../src/api/keys.ts";
import type { Fetched } from "../src/api/query.ts";
import type { MeBody } from "../src/api/shapes.ts";
import { LabData, labClient } from "../src/lab/LabData.tsx";

function Name() {
  const me = useQuery<Fetched<MeBody>>({
    queryKey: keys.me(),
    queryFn: () => Promise.reject(new Error("a screen's own query function: the Lab never runs it")),
  });
  return <Text>{me.data?.data.display_name ?? "nothing"}</Text>;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  global.fetch = jest.fn(() => Promise.reject(new Error("no network in the Lab")));
});

test("a state reading a query renders the fixture, with no request and nothing stored", async () => {
  await render(
    <LabData>
      <Name />
    </LabData>,
  );
  expect(await screen.findByText("Ben")).toBeTruthy();
  expect(global.fetch).not.toHaveBeenCalled();
  expect(await AsyncStorage.getAllKeys()).toEqual([]);
});

test("a query the Lab didn't seed fails at once instead of fetching", async () => {
  const client = labClient();
  await expect(client.query({ queryKey: ["localities"] })).rejects.toThrow("the Lab never fetches");
  expect(global.fetch).not.toHaveBeenCalled();
});
