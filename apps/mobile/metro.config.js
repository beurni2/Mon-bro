// Metro's settings: Expo's defaults, and a production build without the Lab (docs/TECH-DESIGN.md
// section 2: "Production builds leave it out, and app-release checks that"). With
// EXPO_PUBLIC_MONBRO_ENV=prod, the Lab's route, its registry and the fixtures are left out of the
// files Metro sees, so Expo Router has no `lab` route to list and nothing can bundle them; a file
// that still imports one fails the build instead of shipping it. `scripts/release-check.mts`
// proves it on the exported bundle.
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

/** The folders a production build leaves out, as Metro block patterns. */
function labFolders(root) {
  return ["app/lab", "src/lab", "fixtures"].map((folder) => {
    const absolute = path.join(root, folder).replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
    return new RegExp(`^${absolute}(?:[\\\\/].*)?$`);
  });
}

if (process.env.EXPO_PUBLIC_MONBRO_ENV === "prod") {
  const existing = config.resolver.blockList;
  const list = existing === undefined ? [] : Array.isArray(existing) ? existing : [existing];
  config.resolver.blockList = [...list, ...labFolders(__dirname)];
}

module.exports = config;
module.exports.labFolders = labFolders;
