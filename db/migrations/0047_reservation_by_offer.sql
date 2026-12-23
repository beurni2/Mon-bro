-- 0047: the reservations of an offer, whatever became of them (spec §4, §5; T59; docs/plans/
-- stage-2-offer-sold.md). An offer's state asks for the one of its current version, held or handed over
-- (services/api/src/offer-states.ts `offerRows`), for each offer of a branch's or a request's list, and 0027's
-- index holds those held alone. Expansion only (T59).
CREATE INDEX reservation_by_offer ON app.reservation (offer_id, offer_version);
