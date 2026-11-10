import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const apiUrl = String(process.env.CLOUDFLARE_API_URL || "").trim().replace(/\/+$/, "");
if (!/^https:\/\/[a-z0-9.-]+(?::\d+)?(?:\/.*)?$/i.test(apiUrl)) {
  throw new Error("CLOUDFLARE_API_URL must be set to the HTTPS base URL of the deployed Cloudflare Worker.");
}
const file = resolve("frontend/legacy/index.html");
const source = readFileSync(file, "utf8");
const assignment = /window\.UKAZ_CLOUDFLARE_API_URL\s*=\s*(["']).*?\1\s*;/;
if (!assignment.test(source)) {
  throw new Error("Cloudflare API URL configuration was not found in frontend/legacy/index.html.");
}
const output = source.replace(assignment, "window.UKAZ_CLOUDFLARE_API_URL=" + JSON.stringify(apiUrl) + ";");
if (!output.includes("window.UKAZ_CLOUDFLARE_API_URL=" + JSON.stringify(apiUrl) + ";")) {
  throw new Error("Cloudflare API URL injection verification failed.");
}
writeFileSync(file, output, "utf8");
console.log("Verified Cloudflare Worker URL in the frontend:", apiUrl);
