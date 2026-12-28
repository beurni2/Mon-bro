// The photo a product's latest version names, read on its own (getStudioCatalogImage; cat §4.1, §4.3): whatever its
// state, since a version keeps the photo it named once that one is withdrawn (T64). Null when it couldn't be read.
import { call, type CatalogImageBody } from "../../../../../src/api.ts";
import { storageOrigin } from "../../../../../src/config.ts";
import { pickPhoto, type Photo } from "../../../../../src/photos.ts";
import type { Auth } from "../../../signed-step.ts";

export async function readPhoto(id: string, { token, mock }: Auth): Promise<Photo | null> {
  const read = await call<CatalogImageBody>("getStudioCatalogImage", {
    method: "get",
    path: `/v1/studio/catalog-images/${encodeURIComponent(id)}`,
    token,
    mock,
  });
  const photo = read.ok ? pickPhoto(read.data, storageOrigin()) : null;
  return photo?.id === id ? photo : null;
}
