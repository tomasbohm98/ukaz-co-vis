import fs from "node:fs";
import { spawnSync } from "node:child_process";
const html=fs.readFileSync("frontend/index.html","utf8");
const scripts=[...html.matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script>/gi)];
const inline=scripts.filter(m=>!/(?:^|\\s)src\\s*=/.test(m[1])).map(m=>m[2]).filter(x=>x.trim());
if(!inline.length) throw new Error("No inline frontend module found");
for(const [i,source] of inline.entries()){
  const result=spawnSync(process.execPath,["--check","--input-type=module"],{input:source,encoding:"utf8"});
  if(result.status!==0){process.stderr.write(result.stderr||result.stdout);throw new Error("Frontend inline script "+i+" failed syntax check");}
}
const client=fs.readFileSync("frontend/cloudflare-client.js","utf8");
const result=spawnSync(process.execPath,["--check","--input-type=module"],{input:client,encoding:"utf8"});
if(result.status!==0){process.stderr.write(result.stderr||result.stdout);throw new Error("Cloudflare client syntax check failed");}
console.log("Frontend module syntax OK");
