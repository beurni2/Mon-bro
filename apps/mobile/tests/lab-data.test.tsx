// The Lab's data (src/lab/LabData.tsx): every Lab state renders from the fixtures, through the same
// queries the screens use, and never reaches the network or the phone's storage, whatever query or
// command a screen builds from the client it takes with `useApi`.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMutation, useQuery } from "@tanstack/react-query";
import { render, renderHook, screen, waitFor } from "@testing-library/react-native";
import { useEffect } from "react";
import { Text } from "react-native";

import { useApi } from "../src/api/ApiContext.tsx";
import { api } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { fetched, type Fetched } from "../src/api/query.ts";
import { isMe, type MeBody } from "../src/api/shapes.ts";
import { LabData, labClient, labSend } from "../src/lab/LabData.tsx";
import { saveSession } from "../src/session/storage.ts";

const anything = (value: unknown): value is unknown => value !== undefined;

function Name() {
  const send = useApi();
  const me = useQuery<Fetched<MeBody>>({
    queryKey: keys.me(),
    queryFn: () => fetched(send, { method: "GET", path: "/v1/me" }, isMe),
  });
  return <Text>{me.data?.data.display_name ?? "nothing"}</Text>;
}

/** A screen that reads what the Lab didn't seed and sends a command, as slices 3 to 7 will. */
function Unseeded() {
  const send = useApi();
  const localities = useQuery({
    queryKey: keys.localities(),
    queryFn: () => fetched(send, { method: "GET", path: "/v1/localities" }, anything),
  });
  const zones = useMutation({
    mutationFn: () => fetched(send, { method: "PUT", path: "/v1/me/zones", body: { zone_ids: [] } }, anything),
  });
  const { mutate } = zones;
  useEffect(() => {
    mutate();
  }, [mutate]);
  return (
    <Text>
      {localities.status} {zones.status} {send === labSend ? "lab" : "app"}
    </Text>
  );
}

beforeEach(async () => {
  await AsyncStorage.clear();
  global.fetch = jest.fn(() => Promise.reject(new Error("no network in the Lab")));
  // A tester signed in on the phone: the app's own client would send with this session's token.
  await saveSession({
    access_token: "access-sentinel-5d0e",
    access_expires_at: "2026-12-08T09:00:00.000Z",
    refresh_token: "refresh-sentinel-0c4b",
    refresh_expires_at: "2027-01-07T08:00:00.000Z",
    phone_suffix: "27",
    api: "https://monbro-api-dev.fly.dev",
  });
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

test("a screen's own query and command, built from useApi, fail at once in the Lab and never fetch", async () => {
  await render(
    <LabData>
      <Unseeded />
    </LabData>,
  );
  await waitFor(() => {
    expect(screen.getByText("error error lab")).toBeTruthy();
  });
  expect(global.fetch).not.toHaveBeenCalled();
});

test("outside the Lab, useApi gives the app's own client", async () => {
  const hook = await renderHook(() => useApi());
  expect(hook.result.current).toBe(api);
});

test("a query or command with no function of its own fails at once instead of fetching", async () => {
  const client = labClient();
  await expect(client.query({ queryKey: ["localities"] })).rejects.toThrow("the Lab never fetches");
  await expect(client.getMutationCache().build(client, {}).execute(undefined)).rejects.toThrow("the Lab never fetches");
  expect(global.fetch).not.toHaveBeenCalled();
  client.clear();
});
