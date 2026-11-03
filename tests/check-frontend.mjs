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
