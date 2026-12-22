// The response's shape in each guidance mode, as the JSON Schema a live model's JSON Mode is given
// (./workers-ai.ts; ai §12.2; docs/plans/stage-2a-live.md section 3): the keys and types the mode's
// instructions name (./prompts.ts), nothing of the context. It only helps the model answer in shape: the
// server validates every answer against the context all the same (./validate.ts; T67).

import Type from "typebox";
import type { AiMode } from "./models.ts";

const Exactly = { additionalProperties: false } as const;
const opt = Type.Optional;
const oneOf = (...values: readonly string[]) => Type.String({ enum: [...values] });
const Source = oneOf("explicit", "inferred");
const Next = oneOf("clarify", "review_requirements", "retrieve_matches", "manual_input_required");
const Said = Type.Union([Type.String(), Type.Number(), Type.Boolean()]);
const whole = (source = Source) => opt(Type.Object({ value: Type.Integer(), source }, Exactly));
const Category = Type.Object({ id: Type.String(), source: Source }, Exactly);
const conditionOf = (...values: readonly string[]) => Type.Object({ value: oneOf(...values), source: Source }, Exactly);
const clarificationOf = (...fields: readonly string[]) =>
  Type.Object(
    {
      reason: oneOf("ambiguous_term", "conflicting_values", "negation", "unknown_specification"),
      category_ids: opt(Type.Array(Type.String())),
      key: opt(Type.String()),
      field: opt(oneOf(...fields)),
    },
    Exactly,
  );

export const RESPONSES = {
  individual_search: Type.Object(
    {
      category: opt(Category),
      product: opt(Type.Object({ entry_id: Type.String(), version: Type.Integer(), source: Source }, Exactly)),
      requirements: opt(
        Type.Array(
          Type.Object(
            { key: Type.String(), value: Said, importance: oneOf("required", "preferred"), source: Source },
            Exactly,
          ),
        ),
      ),
      unknown_keys: opt(Type.Array(Type.String())),
      condition: opt(conditionOf("new", "used", "either")),
      quantity: whole(),
      // Only ever as said (T8).
      max_total_xof: whole(oneOf("explicit")),
      next: Next,
      clarification: opt(clarificationOf("condition", "quantity", "max_total_xof")),
    },
    Exactly,
  ),
  merchant_product_selection: Type.Object(
    {
      category: opt(Category),
      brand: opt(Type.Object({ value: Type.String(), source: Source }, Exactly)),
      attributes: opt(Type.Array(Type.Object({ key: Type.String(), value: Said, source: Source }, Exactly))),
      unknown_keys: opt(Type.Array(Type.String())),
      condition: opt(conditionOf("new", "used")),
      next: Next,
      clarification: opt(clarificationOf("condition")),
    },
    Exactly,
  ),
  merchant_private_offer: Type.Object(
    {
      registration_id: opt(Type.Object({ value: Type.String(), source: Source }, Exactly)),
      unit_price_xof: whole(),
      warranty_months: whole(),
      valid_for: opt(Type.Object({ days: opt(Type.Integer()), hours: opt(Type.Integer()), source: Source }, Exactly)),
      explain: opt(Type.String()),
      next: Next,
    },
    Exactly,
  ),
} as const satisfies Record<AiMode, Type.TObject>;
