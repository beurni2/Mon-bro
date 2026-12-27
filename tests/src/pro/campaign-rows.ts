// The rows a Plan d'offre's product needs, for its tests: an approved photo of the catalogue's, as Studio and the worker
// leave one (db/migrations/0017), and an entry's next published version.
import type { ISql, TransactionSql } from "postgres";
import { randomId } from "../random.ts";

/** An approved photo and its squares, uploaded and approved by the operator `admin`: its id. */
export async function approvedImage(sql: ISql, admin: string, at: string): Promise<string> {
  const [upload, image] = [randomId("upl"), randomId("img")];
  await sql`
    INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, ready_byte_size,
                            width, height, checksum, url_expires_at, created_at, ready_at, updated_at)
    VALUES (${upload}, NULL, ${admin}, 'catalog_image', 'image/jpeg', 120000, 'ready', 54321, 1200, 900,
            ${"a".repeat(64)}, ${at}::timestamptz + interval '15 minutes', ${at}, ${at}, ${at})`;
  await sql`
    INSERT INTO app.catalog_image (id, upload_id, derivatives, sides, uploaded_by, version, created_at, updated_at)
    VALUES (${image}, ${upload}, 0, '{}', ${admin}, 1, ${at}, ${at})`;
  await sql`
    UPDATE app.catalog_image
    SET decision = 'approved', kind = 'representative', rights_basis = 'owned', source = 'Photographie du fondateur',
        alt_text = 'Un ventilateur, vu de face', approved_by = ${admin}, approved_at = ${at}, decided_by = ${admin},
        decided_at = ${at}, version = 2, updated_at = ${at}
    WHERE id = ${image}`;
  await sql`UPDATE app.catalog_image SET derivatives = 1, sides = '{160,320,640,1200}' WHERE id = ${image}`;
  return image;
}

/**
 * The entry's published version again, one number later, by `by`: nothing else changed but its title or its photo, a
 * representative one, if given.
 */
export async function nextVersion(
  tx: TransactionSql,
  entryId: string,
  next: { readonly by: string; readonly at: string; readonly title?: string; readonly imageId?: string },
): Promise<void> {
  const { by, at, title = null, imageId = null } = next;
  await tx`
    INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                     title, brand, model, generic, pack_count, pack_container, size_value, size_unit,
                                     attributes, required_attribute_keys, conditions, aliases, image_id, image_kind,
                                     placeholder, saved_at, saved_by)
    SELECT entry_id, kind, category_id, number + 1, 'draft', ready_for_review, schema_version,
           COALESCE(${title}, title), brand, model, generic, pack_count, pack_container, size_value, size_unit,
           attributes, required_attribute_keys, conditions, aliases, COALESCE(${imageId}, image_id),
           CASE WHEN ${imageId}::text IS NULL THEN image_kind ELSE 'representative' END,
           placeholder AND ${imageId}::text IS NULL, ${at}, ${by}
    FROM app.catalog_version
    WHERE entry_id = ${entryId} AND state = 'published'`;
  await tx`
    UPDATE app.catalog_version SET state = 'published', published_at = ${at}, published_by = ${by}
    WHERE entry_id = ${entryId} AND state = 'draft'`;
}
