// What the smoke tests' scan calls an operator's account id (e2e/operator-ids.ts, T9): every one, wherever it stands,
// and never the random name that Next gives a page's payload.
import { describe, expect, it } from "vitest";

import { operatorIdsIn } from "../e2e/operator-ids.ts";

/** The payload's own keys, as Next 16.5 writes them for the viewport and the metadata. */
const viewport = (key: string) => `["$","$Ld","${key}",{"children":"$Le"}]`;
const metadata = (key: string) => `["$","$L10","${key}",{"children":[]}]`;
const pair = (name: string) => `[null,${viewport(`${name}v`)},${metadata(`${name}m`)}]`;
const NAME = "jhNXm3-Y6aR4cusr_1vQ0";

describe("operatorIdsIn", () => {
  it("finds an account's id wherever it stands, each once", () => {
    for (const sent of [
      '{"by":"usr_founder"}',
      'self.__next_f.push([1,"{\\"by\\":\\"usr_founder\\"}"])',
      "<a href=/equipe?par=usr_founder>",
      "%3Dusr_founder&x",
      "Décidé par\\nusr_founder, puis usr_founder",
    ]) {
      expect(operatorIdsIn(sent), sent).toEqual(["usr_founder"]);
    }
    expect(operatorIdsIn("usr_ben usr_founder")).toEqual(["usr_ben", "usr_founder"]);
    expect(operatorIdsIn("Awa, administratrice")).toEqual([]);
  });

  it("leaves out the random name of a page's payload, and that alone", () => {
    expect(operatorIdsIn(pair(NAME))).toEqual([]);
    expect(operatorIdsIn(`${pair(NAME)}{"by":"usr_founder"}`)).toEqual(["usr_founder"]);
  });

  it("leaves out nothing else that looks like it", () => {
    const [v, m] = ["usr_1vQ0v", "usr_1vQ0m"];
    // One key without the other, or beside a third.
    expect(operatorIdsIn(viewport(`${NAME}v`))).toEqual([v]);
    expect(operatorIdsIn(metadata(`${NAME}m`))).toEqual([m]);
    expect(operatorIdsIn(`${pair(NAME)}${viewport(`${NAME}x`)}`)).toEqual(["usr_1vQ0x"]);
    // A longer or a shorter name.
    expect(operatorIdsIn(pair(`${NAME}x`))).toEqual(["usr_1vQ0xv", "usr_1vQ0xm"]);
    expect(operatorIdsIn(pair(NAME.slice(1)))).toEqual([v, m]);
    // The same words anywhere but in the two keys.
    expect(operatorIdsIn(`["${NAME}v","${NAME}m",0]`)).toEqual([v, m]);
    expect(operatorIdsIn(`["$","p","${NAME}v",{}]["$","p","${NAME}m",{}]`)).toEqual([v, m]);
    expect(operatorIdsIn(`["$","$Ld","${NAME}v et","${NAME}v",]["$","$Ld","${NAME}m et","${NAME}m",]`)).toEqual([v, m]);
    // An account's id as long as a key, beside another that differs by its last letter alone.
    expect(operatorIdsIn(pair("usr_5aR4cUdSH0xXYv12a"))).toEqual(["usr_5aR4cUdSH0xXYv12av", "usr_5aR4cUdSH0xXYv12am"]);
  });
});
