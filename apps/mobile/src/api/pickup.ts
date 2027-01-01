// Where a shop is now, beside the address something was agreed at, when the shop has moved since (the contract's
// PickupPlace.moved_to; FQ176; T72).

export type Spot = { address: string; landmark: string | null };

const spot = ({ address, landmark }: { address: string; landmark?: string | undefined }): Spot => ({
  address,
  landmark: landmark ?? null,
});

type PlaceBody = Parameters<typeof spot>[0] & { moved_to?: Parameters<typeof spot>[0] };

/** Its new address; null while it's where it was. */
export const movedTo = ({ moved_to: now }: PlaceBody): Spot | null => (now ? spot(now) : null);

/** The address it has now. */
export const spotNow = (place: PlaceBody): Spot => movedTo(place) ?? spot(place);
