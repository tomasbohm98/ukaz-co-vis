import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const apiUrl = String(process.env.CLOUDFLARE_API_URL || "").trim().replace(/\/+$/, "");
if (!/^https:\/\/[a-z0-9.-]+(?::\d+)?(?:\/.*)?$/i.test(apiUrl)) {
  throw new Error("CLOUDFLARE_API_URL must be set to the HTTPS base URL of the deployed Cloudflare Worker.");
}
const file = resolve("frontend/legacy/index.html");
const source = readFileSync(file, "utf8");
const marker = 'window.UKAZ_CLOUDFLARE_API_URL="";';
if (!source.includes(marker)) {
  throw new Error("Cloudflare API URL injection marker was not found in frontend/legacy/index.html.");
}
writeFileSync(file, source.replace(marker, "window.UKAZ_CLOUDFLARE_API_URL=" + JSON.stringify(apiUrl) + ";"), "utf8");
console.log("Injected Cloudflare Worker URL into the frontend.");
