/** No picture and no sound: 404 without a word, or 503 for a messenger to come back. */
export const nothing = (status: 404 | 503) =>
  new Response(null, {
    status,
    headers: { "Cache-Control": "no-store", ...(status === 503 ? { "Retry-After": "60" } : {}) },
  });
