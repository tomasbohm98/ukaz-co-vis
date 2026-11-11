import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const root = resolve("frontend/legacy");
const modules = resolve(root, "node_modules");
const vendor = resolve(root, "vendor");

function copyRequired(source, destination, options = {}) {
  const from = resolve(modules, source);
  if (!existsSync(from)) throw new Error("Missing frontend dependency asset: " + source);
  mkdirSync(dirname(destination), { recursive: true });
  cpSync(from, destination, { recursive: true, ...options });
}

copyRequired("qrcode-generator/qrcode.js", resolve(vendor, "qrcode-generator/qrcode.js"));
copyRequired("leaflet/dist/leaflet.js", resolve(vendor, "leaflet/leaflet.js"));
copyRequired("leaflet/dist/leaflet.css", resolve(vendor, "leaflet/leaflet.css"));
copyRequired("leaflet/dist/images", resolve(vendor, "leaflet/images"));
for (const family of ["anton", "manrope", "space-mono"]) {
  copyRequired("@fontsource/" + family, resolve(vendor, "fonts", family));
}

writeFileSync(
  resolve(vendor, "fonts.css"),
  [
    '@import url("./fonts/anton/index.css");',
    '@import url("./fonts/manrope/index.css");',
    '@import url("./fonts/space-mono/index.css");',
    ""
  ].join("\n"),
  "utf8"
);

for (const path of [
  "qrcode-generator/qrcode.js",
  "leaflet/leaflet.js",
  "leaflet/leaflet.css",
  "leaflet/images/marker-icon.png",
  "fonts.css"
]) {
  if (!existsSync(resolve(vendor, path))) throw new Error("Frontend asset packaging failed: " + path);
}

console.log("Packaged local QR, Leaflet and font assets for the Netlify frontend.");
