// What a random test draws from its run's number, so one that fails is played again by it.

/** The mulberry32 generator: the same numbers for the same seed. */
export function drawn(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  return {
    upTo: (most: number) => Math.floor(next() * (most + 1)),
    chance: (of: number) => next() < of,
    one: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T,
  };
}
export type Draw = ReturnType<typeof drawn>;
