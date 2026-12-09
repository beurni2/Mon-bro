// The app's guards on the answers it reads (src/api/shapes.ts), checked against the contract's own
// examples, as openapi.json publishes them: every example the contract gives passes, and an answer
// missing what the screens rely on is refused, never trusted.
import openapi from "@monbro/contracts/openapi.json";

import { isCategoryList, isLocalityList, isMe, isProContext, isZoneList } from "../src/api/shapes.ts";

type Content = { examples?: Record<string, { value: unknown }> };
type Operation = { operationId?: string; responses?: Record<string, { content?: Record<string, Content> }> };

function examples(operationId: string): unknown[] {
  for (const methods of Object.values(openapi.paths as unknown as Record<string, Record<string, Operation>>))
    for (const operation of Object.values(methods))
      if (operation.operationId === operationId) {
        const ok = Object.entries(operation.responses ?? {}).find(([status]) => status.startsWith("2"))?.[1];
        return Object.values(ok?.content?.["application/json"]?.examples ?? {}).map((example) => example.value);
      }
  return [];
}

test("every example of GET /v1/me and GET /v1/me/pro passes its guard", () => {
  expect(examples("getMe").length).toBeGreaterThan(0);
  for (const value of [...examples("getMe"), ...examples("updateMe"), ...examples("replaceMyZones")])
    expect(isMe(value)).toBe(true);
  expect(examples("getMyPro").length).toBeGreaterThan(0);
  for (const value of examples("getMyPro")) expect(isProContext(value)).toBe(true);
});

test("an answer missing what the screens rely on is refused", () => {
  const [me] = examples("getMe") as Record<string, unknown>[];
  expect(isMe({ ...me, id: undefined })).toBe(false);
  expect(isMe({ ...me, zones: "Gounghin" })).toBe(false);
  expect(isMe({ ...me, zones: [{ id: "zone_gounghin" }] })).toBe(false);
  expect(isMe({ ...me, archived_zones: undefined })).toBe(false);
  expect(isMe({ ...me, version: "3" })).toBe(false);
  expect(isMe({ ...me, profile_complete: "yes" })).toBe(false);
  expect(isMe(null)).toBe(false);
  const [pro] = examples("getMyPro") as Record<string, unknown>[];
  expect(isProContext({ ...pro, branches: undefined })).toBe(false);
  expect(isProContext({ ...pro, merchants: [{ business_name: "Maison Awa" }] })).toBe(false);
  expect(isProContext({ ...pro, branches: [{ branch: { id: "br_1" }, roles: [], capabilities: [] }] })).toBe(false);
  expect(isProContext("<html>")).toBe(false);
});

test("a field the app doesn't know yet is accepted: answers may gain fields (the contract's rule)", () => {
  const [me] = examples("getMe") as Record<string, unknown>[];
  expect(isMe({ ...me, something_new: true })).toBe(true);
});

test("every example of B03's lists passes its guard; one missing what B03 relies on is refused", () => {
  for (const [operation, guard] of [
    ["listLocalities", isLocalityList],
    ["listZones", isZoneList],
    ["listCategories", isCategoryList],
  ] as const) {
    expect(examples(operation).length).toBeGreaterThan(0);
    for (const value of examples(operation)) expect(guard(value)).toBe(true);
  }
  const [cities] = examples("listLocalities") as { items: Record<string, unknown>[] }[];
  expect(isLocalityList({ items: [{ ...cities?.items[0], active: "yes" }] })).toBe(false);
  expect(isLocalityList({ items: [{ id: "loc_ouagadougou" }] })).toBe(false);
  const [zones] = examples("listZones") as { locality_id: string; items: Record<string, unknown>[] }[];
  // A zone of another city in a city's list is no answer to the question.
  expect(isZoneList({ ...zones, items: [{ ...zones?.items[0], locality_id: "loc_bobo_dioulasso" }] })).toBe(false);
  expect(isZoneList({ items: zones?.items })).toBe(false);
  expect(isCategoryList({ items: [{ id: "cat_tv", name: "TV", parent_id: 3 }] })).toBe(false);
  expect(isCategoryList(null)).toBe(false);
});
