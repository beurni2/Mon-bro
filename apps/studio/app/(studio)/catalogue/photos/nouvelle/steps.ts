// S02 / Photothèque's upload (cat §4.2; ADR-046; T14, T15, T54): what it asks for one image of the library. The step
// itself, its key, its doubt and its ticket, is ../../../upload-steps.ts's.
import type { CatalogImageUploadBody } from "../../../../../src/api.ts";
import type { UploadDoor } from "../../../upload-steps.ts";

export const PHOTO_DOOR: UploadDoor<CatalogImageUploadBody> = {
  operation: "createStudioCatalogUpload",
  path: "/v1/studio/catalog-images",
  made: (answer) => ({ id: answer.image_id, upload: answer.upload }),
};
