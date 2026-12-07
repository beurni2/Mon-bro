// The cookie key Studio runs with in the smoke tests (playwright.config.ts), so the tests can plant
// and open its sealed cookies (src/seal.ts). A test key: never used anywhere else.
export const COOKIE_KEY = Buffer.alloc(32, 0x5a).toString("base64");
