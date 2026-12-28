// The answer's shape in each guidance mode, as the JSON Schema a live model's JSON Mode is given
// (./workers-ai.ts; ai §12.2; docs/plans/stage-2a-live.md section 3). It only helps the model answer in shape:
// the server validates every answer against the context all the same (./validate.ts; T67). Every mode's but the
// private offer's is a list of facts (./facts.ts; ADR-069): a shape with an optional key for everything was a form,
// and the model filled it, with a budget and numbers nobody said (docs/plans/stage-2a-guidance-shape.md).

import Type from "typebox";
import { ABOUT, HOWS, MAX_FACTS } from "./facts.ts";
import type { AiMode } from "./models.ts";

const Exactly = { additionalProperties: false } as const;
const opt = Type.Optional;
const oneOf = (...values: readonly string[]) => Type.String({ enum: [...values] });

/**
 * A list of facts, each about one of `about`; its quote first, so the model finds the words before their meaning; its
 * « how » only when it isn't a plain need, so an answer stays short.
 */
const factsAbout = (about: readonly string[], hows: readonly string[] = HOWS.filter((how) => how !== "must")) =>
  Type.Object(
    {
      facts: Type.Array(
        Type.Object(
          {
            said: Type.String(),
            what: oneOf(...about),
            ...(hows.length === 0 ? {} : { how: opt(oneOf(...hows)) }),
            value: Type.Union([Type.String(), Type.Number(), Type.Boolean(), Type.Null()]),
          },
          Exactly,
        ),
        { maxItems: MAX_FACTS },
      ),
    },
    Exactly,
  );

const Source = oneOf("explicit", "inferred");
const Whole = Type.Object({ value: Type.Integer(), source: Source }, Exactly);
/** The private offer's form (response version 1). */
const Offer = Type.Object(
  {
    registration_id: opt(Type.Object({ value: Type.String(), source: Source }, Exactly)),
    unit_price_xof: opt(Whole),
    warranty_months: opt(Whole),
    valid_for: opt(Type.Object({ days: opt(Type.Integer()), hours: opt(Type.Integer()), source: Source }, Exactly)),
    explain: opt(Type.String()),
    next: oneOf("clarify", "review_requirements", "retrieve_matches", "manual_input_required"),
  },
  Exactly,
);

/** The attribute keys `context`'s schemas have, each once. */
function keysIn(context: string): string[] {
  const { schemas } = JSON.parse(context) as {
    readonly schemas: readonly { readonly attributes: readonly { readonly key: string }[] }[];
  };
  return [...new Set(schemas.flatMap((schema) => schema.attributes.map((attribute) => attribute.key)))];
}

/** The shape of `mode`'s answer about `context`: a fact is about the mode's own things or a key the context gives. */
export const shapeOf = (mode: AiMode, context: string): Type.TObject => {
  if (mode === "merchant_private_offer") return Offer;
  // A plan's terms have no schema, and nothing said of them is only wished for: the server reads « sans acompte ».
  if (mode === "merchant_offering_plan_creation") return factsAbout(ABOUT[mode], []);
  return factsAbout([...ABOUT[mode], ...keysIn(context)]);
};
