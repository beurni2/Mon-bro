-- What Studio's catalog changes leave of a sale already promised (cat §2.3, §5.3; T27, T64, T72).

-- A reservation held when its product is archived is still handed over: 0011 refused every movement a branch
-- makes on a variant that isn't active, the handover too, which 0029 added. Nothing else moves at the branch
-- (FQ78). A merge never leaves one behind: it's refused while the duplicate has units reserved (T22).
CREATE OR REPLACE FUNCTION app.stock_move_of_active() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.variant v
                 WHERE v.id = NEW.variant_id
                   AND (v.status = 'active' OR (v.status = 'archived' AND NEW.reason = 'handover'))) THEN
    RAISE EXCEPTION 'app.stock_move: insert refused: a branch moves the stock of an active variant only'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- An offer made for a product merged since is reserved as the one kept, as a private answer is (0052): its
-- units and its shop's registration have moved there. Its price, quantity and other terms stay the offer's; the
-- version is one of the kept product's that was published: which is the latest is the API's to say.
CREATE OR REPLACE FUNCTION app.keep_reservation() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v app.offer_version;
  told boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.source = 'offer' THEN
      SELECT * INTO v FROM app.offer_version ov WHERE ov.offer_id = NEW.offer_id AND ov.version = NEW.offer_version;
      told := EXISTS (SELECT 1 FROM app.intent i WHERE i.id = NEW.intent_id AND i.user_id = NEW.user_id)
        AND EXISTS (SELECT 1 FROM app.offer o
                    WHERE o.id = NEW.offer_id AND o.intent_id = NEW.intent_id AND o.branch_id = NEW.branch_id
                      AND o.registration_id = NEW.registration_id AND o.version = NEW.offer_version)
        AND ROW(v.intent_id, v.condition, v.alternative, v.quantity, v.unit_price_xof, v.fees, v.total_xof)
            IS NOT DISTINCT FROM
            ROW(NEW.intent_id, NEW.condition, NEW.alternative, NEW.quantity, NEW.unit_price_xof, NEW.fees,
                NEW.total_xof)
        AND app.variant_now(v.variant_id) = NEW.variant_id
        AND CASE WHEN v.variant_id = NEW.variant_id THEN v.catalog_version = NEW.catalog_version
                 ELSE EXISTS (SELECT 1 FROM app.catalog_version cv
                              WHERE cv.entry_id = NEW.variant_id AND cv.number = NEW.catalog_version
                                AND cv.state = 'published') END;
    ELSIF NEW.source = 'daily_price' THEN
      told := EXISTS (
        SELECT 1 FROM app.retail_quote q
        WHERE q.id = NEW.price_id AND q.version = NEW.price_version AND q.branch_id = NEW.branch_id
          AND q.variant_id = NEW.variant_id AND q.catalog_version = NEW.catalog_version
          AND q.availability = 'in_stock' AND q.amount_xof = NEW.unit_price_xof
          AND q.confirmed_at <= NEW.created_at AND NEW.created_at < q.confirmed_at + interval '24 hours');
    ELSE
      -- An answer given for a pack merged since is for the one kept (T64), at a version of it that was published: which
      -- is the latest is the API's to say, since a publication isn't held off here.
      told := EXISTS (
        SELECT 1 FROM app.price_answer a JOIN app.price_inquiry i ON i.id = a.inquiry_id
        WHERE a.id = NEW.answer_id AND a.version = NEW.answer_version AND a.branch_id = NEW.branch_id
          AND i.user_id = NEW.user_id AND app.variant_now(a.variant_id) = NEW.variant_id
          AND CASE WHEN a.variant_id = NEW.variant_id THEN a.catalog_version = NEW.catalog_version
                   ELSE EXISTS (SELECT 1 FROM app.catalog_version cv
                                WHERE cv.entry_id = NEW.variant_id AND cv.number = NEW.catalog_version
                                  AND cv.state = 'published') END
          AND a.state = 'held' AND a.amount_xof = NEW.unit_price_xof
          AND a.answered_at <= NEW.created_at AND NEW.created_at < a.answered_at + interval '24 hours');
    END IF;
    IF NEW.state <> 'reserved' OR NEW.version <> 1 OR NEW.on_hold OR NEW.updated_at <> NEW.created_at
       OR told IS NOT TRUE
       OR NOT EXISTS (SELECT 1 FROM app.branch_product r
                      WHERE r.id = NEW.registration_id AND r.branch_id = NEW.branch_id
                        AND r.variant_id = NEW.variant_id AND r.condition = NEW.condition)
    THEN
      RAISE EXCEPTION 'app.reservation: insert refused: a reservation is made reserved, at version 1, by its buyer, with its source''s current terms'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.user_id, NEW.source, NEW.intent_id, NEW.offer_id, NEW.offer_version, NEW.price_id,
         NEW.price_version, NEW.answer_id, NEW.answer_version, NEW.branch_id, NEW.registration_id,
         NEW.variant_id, NEW.catalog_version, NEW.condition, NEW.alternative, NEW.quantity, NEW.unit_price_xof,
         NEW.fees, NEW.total_xof, NEW.pickup_address, NEW.pickup_landmark, NEW.pickup_hours, NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.user_id, OLD.source, OLD.intent_id, OLD.offer_id, OLD.offer_version, OLD.price_id,
         OLD.price_version, OLD.answer_id, OLD.answer_version, OLD.branch_id, OLD.registration_id,
         OLD.variant_id, OLD.catalog_version, OLD.condition, OLD.alternative, OLD.quantity, OLD.unit_price_xof,
         OLD.fees, OLD.total_xof, OLD.pickup_address, OLD.pickup_landmark, OLD.pickup_hours, OLD.created_at) THEN
    RAISE EXCEPTION 'app.reservation: update refused: a reservation keeps its terms as reserved'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.state <> 'reserved' OR NEW.version <> OLD.version + 1 OR NEW.updated_at < OLD.updated_at THEN
    RAISE EXCEPTION 'app.reservation: update refused: a reserved reservation moves one version at a time, and an ended one stays as it ended'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
