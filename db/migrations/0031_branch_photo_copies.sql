-- 0031: a published storefront's photos, public (spec §18, §25; ux W03, B31; ADR-010, ADR-056; FQ88; T14,
-- T50; docs/plans/stage-2-storefront.md section 5). The worker makes a public copy of a branch photo while
-- it's shown (attached, its branch published) and removes it once it isn't (ADR-056); the photo and its
-- checked copy stay private and kept, as 0008 keeps them. Expansion only (T59). The API's time module gives
-- every instant, after the locks (T1); no column has a time default.

-- ---- The worker's record of a photo's public copy, one row per photo, made when its first derive takes a
-- number (services/api/src/branch-photo-jobs.ts). Its copies sit at `branch/<key>/<n>.jpg`: `key` is drawn
-- for the copy and never changes, so a public address never names the photo's own id, which the shop's
-- forms use and the storefront never shows (T9). `made` counts the numbers taken, each taken before its
-- copy is put, so a removal knows every number a copy may sit at and a URL never serves two pictures
-- (ADR-046's versioned paths); it never goes down, and a removal takes one too, which no copy is put at.
-- `live` is the number whose copy is in the public bucket whole, with its size, or null: the reads name a
-- URL only for a live copy of a photo shown at read time. `taken_at` is when a derive last took a number;
-- `removed_at` when the last removal's list of numbers was made, recorded once Storage removed them all,
-- so the hourly look can remove once more a copy whose put was still on its way then. Never deleted.
CREATE TABLE app.branch_photo_copy (
  photo_id app.id PRIMARY KEY REFERENCES app.branch_photo (upload_id),
  key app.id NOT NULL UNIQUE,
  made integer NOT NULL CHECK (made >= 1),
  live integer CHECK (live >= 1),
  width integer CHECK (width >= 1),
  height integer CHECK (height >= 1),
  taken_at timestamptz NOT NULL,
  removed_at timestamptz,
  updated_at timestamptz NOT NULL,
  CHECK (live IS NULL OR live <= made),
  CHECK ((live IS NULL) = (width IS NULL)),
  CHECK ((live IS NULL) = (height IS NULL))
);
ALTER TABLE app.branch_photo_copy ENABLE ROW LEVEL SECURITY;

-- A copy keeps its photo and key, and a number once taken stays taken.
CREATE FUNCTION app.keep_branch_photo_copy() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.photo_id, NEW.key) IS DISTINCT FROM ROW(OLD.photo_id, OLD.key) OR NEW.made < OLD.made THEN
    RAISE EXCEPTION 'app.branch_photo_copy: update refused: a copy keeps its photo, its key and the numbers it took'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER branch_photo_copy_terms BEFORE UPDATE ON app.branch_photo_copy
  FOR EACH ROW EXECUTE FUNCTION app.keep_branch_photo_copy();
CREATE TRIGGER branch_photo_copy_kept BEFORE DELETE ON app.branch_photo_copy
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a photo''s public copies are kept on record');
CREATE TRIGGER branch_photo_copy_no_truncate BEFORE TRUNCATE ON app.branch_photo_copy
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('photos'' public copies are kept on record');

-- ---- The worker's two jobs for a branch photo, each keyed by the photo: its public copy made, removed.
ALTER TABLE app.job
  DROP CONSTRAINT job_kind_check,
  ADD CONSTRAINT job_kind_check
    CHECK (kind IN ('upload.check', 'upload.retention', 'catalog_image.derive', 'catalog_image.withdraw',
                    'reservation.lapse', 'branch_photo.derive', 'branch_photo.withdraw'));
