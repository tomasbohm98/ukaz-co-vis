import fs from "node:fs";
import { spawnSync } from "node:child_process";

function checkJavaScript(source, label) {
  const result = spawnSync(process.execPath, ["--check", "--input-type=module"], {
    input: source,
    encoding: "utf8"
  });
  if (result.status !== 0) {
    process.stderr.write(result.stderr || result.stdout);
    throw new Error(label + " failed syntax check");
  }
}

function inlineScripts(html, label) {
  const scripts = [];
  let cursor = 0;
  while ((cursor = html.indexOf("<script", cursor)) !== -1) {
    const openEnd = html.indexOf(">", cursor);
    if (openEnd < 0) break;
    const close = html.indexOf("</script>", openEnd);
    if (close < 0) break;
    const attrs = html.slice(cursor, openEnd);
    const type = attrs.match(/type=["']([^"']+)["']/i)?.[1];
    const isJavaScript = !type || /^(text|application)\/(javascript|ecmascript)$/i.test(type);
    const source = html.slice(openEnd + 1, close);
    if (!attrs.includes("src=") && isJavaScript && source.trim()) {
      scripts.push(source);
    }
    cursor = close + 9;
  }
  if (!scripts.length) throw new Error("No inline JavaScript found in " + label);
  scripts.forEach((source, index) => checkJavaScript(source, label + " inline script " + index));
  return scripts.length;
}

// Production frontend is Cloudflare-only; verify its view adapter and build-time assets.
const appHtml = fs.readFileSync("frontend/index.html", "utf8");
const appClient = fs.readFileSync("frontend/cloudflare-client.js", "utf8");
const tvHtml = fs.readFileSync("frontend/tv.html", "utf8");
const tvScript = tvHtml.match(/<script type="module">([\\s\\S]*?)<\\/script>/)?.[1];
if (!tvScript) throw new Error("Dedicated TV display is missing its module script");
checkJavaScript(tvScript, "Dedicated TV display");
if (!tvHtml.includes('params.get("room")') || !tvHtml.includes('params.get("token")')) {
  throw new Error("TV display must read its room and display token from the URL fragment");
}
if (tvHtml.includes('"/action"') || tvHtml.includes(".action(")) {
  throw new Error("TV display must remain read-only and must not send room actions");
}
if (!appHtml.includes('new URL("tv.html",location.href)')) {
  throw new Error("Host test client must open the dedicated TV display");
}
if (!appHtml.includes('type="module"')) throw new Error("Primary frontend is missing its module script");
checkJavaScript(appClient, "Primary Cloudflare client");

const legacyHtml = fs.readFileSync("frontend/legacy/index.html", "utf8");
const bombClient = fs.readFileSync("frontend/legacy/bomb-mode.js", "utf8");
checkJavaScript(bombClient, "Bomba mode controller");
if (!legacyHtml.includes('id="gm-bomb"') || !legacyHtml.includes('src="/bomb-mode.js"')) {
  throw new Error("Bomba mode must be reachable from the production frontend");
}
if (/localStorage\.setItem\(['"]ukazCoNevis(?:PlayerName|CustomQuestions|Muted)/.test(legacyHtml)) {
  throw new Error("Player names, custom questions and game preferences must not be persisted in browser storage");
}
if (legacyHtml.includes("ANAGRAM_PROMPTS")) {
  throw new Error("Anagram answers must remain server-side and must not ship in the browser");
}
if (!bombClient.includes('room.start("bomb"') || !bombClient.includes("room.answer(index)")) {
  throw new Error("Bomba mode must use authoritative Cloudflare room actions");
}
const apiClient = fs.readFileSync("frontend/legacy/cloudflare-api.js", "utf8");
const netlifyConfig = fs.readFileSync("netlify.toml", "utf8");
const apiUrl = "https://ukaz-co-vis-game.tomas-bohm98.workers.dev";
if (!netlifyConfig.includes("scripts/prepare-frontend-assets.mjs") || !netlifyConfig.includes("scripts/inject-cloudflare-api-url.mjs")) {
  throw new Error("Netlify build must package local assets and inject the Cloudflare Worker URL");
}
const assetPreparer = fs.readFileSync("scripts/prepare-frontend-assets.mjs", "utf8");
checkJavaScript(assetPreparer, "Frontend asset packaging script");
for (const requiredAsset of ["qrcode-generator/qrcode.js", "leaflet/dist/leaflet.js", "leaflet/dist/leaflet.css", "@fontsource/", '"anton", "manrope", "space-mono"' ]) {
  if (!assetPreparer.includes(requiredAsset)) throw new Error("Frontend asset packaging is missing " + requiredAsset);
}
if (!netlifyConfig.includes('CLOUDFLARE_API_URL = "' + apiUrl + '"')) {
  throw new Error("Netlify must use the production Cloudflare Worker URL");
}
const injector = fs.readFileSync("scripts/inject-cloudflare-api-url.mjs", "utf8");
checkJavaScript(injector, "Cloudflare API URL injection script");

if (/firebase-(app|database)-compat\.js|firebase\.initializeApp|firebaseConfig/i.test(legacyHtml)) {
  throw new Error("Legacy frontend still contains Firebase SDK/configuration");
}
if (legacyHtml.includes('d.innerHTML = `<span class="shape">${SHAPES[i]}</span>${text}`;')) {
  throw new Error("Host quiz renders custom answer text without HTML escaping");
}
if (!legacyHtml.includes('d.innerHTML = `<span class="shape">${SHAPES[i]}</span>${escapeHtml(text)}`;')) {
  throw new Error("Host quiz must escape custom answer text before rendering");
}
if (!legacyHtml.includes("function classicMetaFromWorkerState(state)")) {
  throw new Error("Legacy quiz UI must translate authoritative Worker state into its view model");
}
if (legacyHtml.includes("state.classicMeta")) {
  throw new Error("Legacy quiz UI must not depend on retired client-controlled classic metadata");
}
if (!legacyHtml.includes("phase=meta.phase||phase") || !legacyHtml.includes("const self=players.find(p=>p.id===myId)")) {
  throw new Error("Legacy quiz UI must synchronize phase and current-player state from Cloudflare");
}
if (!legacyHtml.includes('src="/cloudflare-api.js"')) {
  throw new Error("Legacy frontend is missing its explicit Cloudflare API client");
}
if (!legacyHtml.includes('window.UKAZ_CLOUDFLARE_API_URL="https://ukaz-co-vis-game.tomas-bohm98.workers.dev"')) {
  throw new Error("Legacy frontend must contain a safe production API URL fallback");
}
if (legacyHtml.includes("const QUESTIONS_BY_CAT = {") || legacyHtml.includes("Které pohoří je nejdelším souvislým horským pásmem na souši?")) {
  throw new Error("Legacy frontend still contains the server-side quiz question bank or answer-key source");
}
if (!apiClient.includes("async mapLeaderboard(limit=20)") || legacyHtml.includes("Žebříček Slepé mapy bude dostupný po migraci")) {
  throw new Error("Blind Map Hall of Fame must use the D1 leaderboard API");
}
if (legacyHtml.includes("const MAP_PLACES_DB = {") || legacyHtml.includes("function onLeafletMapClick")) {
  throw new Error("Blind Map targets or scoring must not be implemented in the browser");
}
if (!legacyHtml.includes('room.start("blind_map"') || !apiClient.includes('async mapGuess(lat,lng)')) {
  throw new Error("Blind Map solo and multiplayer must use the authoritative Worker actions");
}
if (legacyHtml.includes("cloudflare-db-client.js") || legacyHtml.includes("UKAZ_CLOUDFLARE_DB_URL")) {
  throw new Error("Legacy frontend still references the removed database compatibility client");
}
const remainingRefs = (legacyHtml.match(/db\.ref\s*\(/g) || []).length;
if (remainingRefs !== 0) {
  throw new Error("Legacy frontend still contains " + remainingRefs + " generic db.ref calls");
}
inlineScripts(legacyHtml, "Legacy frontend");
checkJavaScript(apiClient, "Legacy explicit Cloudflare API client");

for (const external of ["fonts.googleapis.com", "unpkg.com/leaflet", "cdn.jsdelivr.net/npm/qrcode-generator"]) {
  if (legacyHtml.includes(external)) throw new Error("Legacy frontend still loads external asset: " + external);
}
const packageJson = JSON.parse(fs.readFileSync("frontend/legacy/package.json", "utf8"));
for (const dependency of ["leaflet", "qrcode-generator", "@fontsource/anton", "@fontsource/manrope", "@fontsource/space-mono"]) {
  if (!packageJson.dependencies?.[dependency]) throw new Error("Missing declared frontend dependency: " + dependency);
}

console.log("Frontend syntax OK; legacy UI has no Firebase SDK or generic database compatibility calls.");
