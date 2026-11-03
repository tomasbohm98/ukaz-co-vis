import fs from "node:fs";
import { spawnSync } from "node:child_process";
const html=fs.readFileSync("frontend/index.html","utf8");
const inline=[];
let cursor=0;
while((cursor=html.indexOf("<script",cursor))!==-1){
  const openEnd=html.indexOf(">",cursor);
  if(openEnd<0) break;
  const close=html.indexOf("</script>",openEnd);
  if(close<0) break;
  const attrs=html.slice(cursor,openEnd);
  const source=html.slice(openEnd+1,close);
  if(!attrs.includes("src=")&&source.trim()) inline.push(source);
  cursor=close+9;
}
if(!inline.length) throw new Error("No inline frontend module found");
for(const [i,source] of inline.entries()){
  const result=spawnSync(process.execPath,["--check","--input-type=module"],{input:source,encoding:"utf8"});
  if(result.status!==0){process.stderr.write(result.stderr||result.stdout);throw new Error("Frontend inline script "+i+" failed syntax check");}
}
const client=fs.readFileSync("frontend/cloudflare-client.js","utf8");
const result=spawnSync(process.execPath,["--check","--input-type=module"],{input:client,encoding:"utf8"});
if(result.status!==0){process.stderr.write(result.stderr||result.stdout);throw new Error("Cloudflare client syntax check failed");}
console.log("Frontend module syntax OK");

const legacy=fs.readFileSync("frontend/legacy/index.html","utf8");
if(legacy.includes("firebase-app-compat.js")||legacy.includes("firebase-database-compat.js")) throw new Error("Legacy frontend still loads Firebase SDK");
if(!legacy.includes("./legacy-firebase-bridge.js")||!legacy.includes("__LEGACY_DB_URL__")) throw new Error("Legacy frontend is missing its Cloudflare DB bridge");
const legacyInline=[];
cursor=0;
while((cursor=legacy.indexOf("<script",cursor))!==-1){
  const openEnd=legacy.indexOf(">",cursor);
  if(openEnd<0) break;
  const close=legacy.indexOf("</script>",openEnd);
  if(close<0) break;
  const attrs=legacy.slice(cursor,openEnd);
  const source=legacy.slice(openEnd+1,close);
  const typeMatch=attrs.match(/type=["']([^"']+)["']/i);
  const jsType=!typeMatch||/^(text|application)\/(javascript|ecmascript)$/i.test(typeMatch[1]);
  if(!attrs.includes("src=")&&jsType&&source.trim()) legacyInline.push(source);
  cursor=close+9;
}
if(!legacyInline.length) throw new Error("No legacy inline scripts found");
for(const [i,source] of legacyInline.entries()){
  const result=spawnSync(process.execPath,["--check","--input-type=module"],{input:source,encoding:"utf8"});
  if(result.status!==0){process.stderr.write(result.stderr||result.stdout);throw new Error("Legacy inline script "+i+" failed syntax check");}
}
const bridge=fs.readFileSync("frontend/legacy/legacy-firebase-bridge.js","utf8");
const bridgeCheck=spawnSync(process.execPath,["--check","--input-type=module"],{input:bridge,encoding:"utf8"});
if(bridgeCheck.status!==0){process.stderr.write(bridgeCheck.stderr||bridgeCheck.stdout);throw new Error("Legacy Cloudflare bridge syntax check failed");}
console.log("Legacy frontend and Cloudflare bridge syntax OK");

for(const external of ["fonts.googleapis.com","unpkg.com/leaflet","cdn.jsdelivr.net/npm/qrcode-generator"]) {
  if(legacy.includes(external)) throw new Error("Legacy frontend still loads external asset: "+external);
}
if(!legacy.includes("./vendor/leaflet/leaflet.js")||!legacy.includes("./vendor/qrcode-generator/qrcode.js")||!legacy.includes("./vendor/fonts.css")) throw new Error("Legacy frontend local vendor assets are not configured");

const vendorFiles=[
  "frontend/legacy/node_modules/leaflet/dist/leaflet.js",
  "frontend/legacy/node_modules/leaflet/dist/leaflet.css",
  "frontend/legacy/node_modules/qrcode-generator/qrcode.js",
  "frontend/legacy/node_modules/@fontsource/anton/400.css",
  "frontend/legacy/node_modules/@fontsource/space-mono/400.css",
  "frontend/legacy/node_modules/@fontsource/space-mono/700.css",
  "frontend/legacy/node_modules/@fontsource/manrope/500.css",
  "frontend/legacy/node_modules/@fontsource/manrope/700.css",
  "frontend/legacy/node_modules/@fontsource/manrope/800.css"
];
for(const file of vendorFiles) if(!fs.existsSync(file)) throw new Error("Missing self-hosted frontend dependency: "+file);
console.log("Self-hosted vendor dependencies OK");
