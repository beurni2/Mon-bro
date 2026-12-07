-- 0003: geography and identity (spec §2, §26; T13, T17; docs/TECH-DESIGN.md section 7;
-- docs/plans/stage-0-schema.md).
--
-- Geography is country → locality → zone → physical branch (T17). V1 has one country, Burkina
-- Faso, with one time zone; branches come with Stage 1. An account is one person, a buyer and,
-- through grants that Stage 1 adds, a shop's staff (spec §18: the same personal identity). Its
-- number lives apart from its profile, so no read of a profile can take the number by accident
-- (spec §26: "Restrict phone access"; T13).

-- A name as people type it, shown in one line: the contract's displayText (common.ts), at most
-- `max` characters; no control character (C0 or C1), line or paragraph separator, or bidirectional
-- control (mark, embedding, override or isolate) anywhere, which could break a push's title or
-- reorder what's shown around it; and no space or character that shows nothing (soft hyphen,
-- zero-width ones, word joiner, Hangul fillers, the blank Braille pattern) at either end, the
-- Unicode spaces named since `\s` follows the server's locale. The API checks it first; this
-- is the backstop.
CREATE FUNCTION app.is_display_text(value text, max integer) RETURNS boolean
  LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT pg_catalog.char_length(value) BETWEEN 1 AND max
     AND value OPERATOR(pg_catalog.~)
         '^[^\s\u0001-\u001f\u007f-\u009f\u00a0\u00ad\u061c\u115f\u1160\u1680\u180e\u2000-\u200f\u2028\u2029\u202a-\u202f\u205f\u2060-\u2064\u2066-\u2069\u2800\u3000\u3164\ufeff\uffa0](?:[^\u0001-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]*[^\s\u0001-\u001f\u007f-\u009f\u00a0\u00ad\u061c\u115f\u1160\u1680\u180e\u2000-\u200f\u2028\u2029\u202a-\u202f\u205f\u2060-\u2064\u2066-\u2069\u2800\u3000\u3164\ufeff\uffa0])?$'
$$;

CREATE TABLE app.locality (
  id app.id PRIMARY KEY,
  name text NOT NULL CHECK (app.is_display_text(name, 80)),
  country_code text NOT NULL CHECK (country_code = 'BF'),
  time_zone text NOT NULL CHECK (time_zone = 'Africa/Ouagadougou'),
  active boolean NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  UNIQUE (name),
  CHECK (updated_at >= created_at)
);
ALTER TABLE app.locality ENABLE ROW LEVEL SECURITY;

-- A zone belongs to one locality (spec §26). (id, locality_id) is unique so that a buyer's zone
-- can be tied to the buyer's own locality by a foreign key.
CREATE TABLE app.zone (
  id app.id PRIMARY KEY,
  locality_id app.id NOT NULL REFERENCES app.locality (id),
  name text NOT NULL CHECK (app.is_display_text(name, 80)),
  active boolean NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  UNIQUE (id, locality_id),
  UNIQUE (locality_id, name),
  CHECK (updated_at >= created_at)
);
ALTER TABLE app.zone ENABLE ROW LEVEL SECURITY;
CREATE INDEX zone_active_by_locality ON app.zone (locality_id) WHERE active;

-- The account and its buyer's profile (spec §26: user, buyer_profile). The name is absent until
-- the person gives one (B03); the locality, until they choose a city.
CREATE TABLE app.app_user (
  id app.id PRIMARY KEY,
  display_name text CHECK (app.is_display_text(display_name, 60)),
  locality_id app.id REFERENCES app.locality (id),
  version app.version NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  UNIQUE (id, locality_id),
  CHECK (updated_at >= created_at)
);
ALTER TABLE app.app_user ENABLE ROW LEVEL SECURITY;

-- The verified number the account signs in with: Burkina Faso's E.164 form, one account per
-- number (spec §26: normalized verified login identifier). Read only by sign-in and by the code's
-- SMS (T13); an answer carries at most its last two digits.
CREATE TABLE app.user_phone (
  user_id app.id PRIMARY KEY REFERENCES app.app_user (id),
  phone_e164 text NOT NULL UNIQUE CHECK (phone_e164 OPERATOR(pg_catalog.~) '^\+226[0-9]{8}$'),
  verified_at timestamptz NOT NULL
);
ALTER TABLE app.user_phone ENABLE ROW LEVEL SECURITY;

-- Mes zones: unique per buyer and zone (docs/TECH-DESIGN.md section 7), each in the buyer's own
-- locality. The two composite keys make a zone of another city, or a zone kept after the buyer
-- changed city, impossible: `PUT /v1/me/zones` replaces the city and the zones together.
CREATE TABLE app.buyer_zone (
  user_id app.id NOT NULL,
  zone_id app.id NOT NULL,
  locality_id app.id NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, zone_id),
  FOREIGN KEY (user_id, locality_id) REFERENCES app.app_user (id, locality_id),
  FOREIGN KEY (zone_id, locality_id) REFERENCES app.zone (id, locality_id)
);
ALTER TABLE app.buyer_zone ENABLE ROW LEVEL SECURITY;
CREATE INDEX buyer_zone_by_zone ON app.buyer_zone (zone_id);
