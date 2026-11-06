#!/usr/bin/env node
/**
 * Firebase Realtime Database playerStats -> Cloudflare D1 importer.
 *
 * Generates a reviewed SQL migration file. It never calls Firebase or
 * Cloudflare and never deletes/changes source data. Apply the generated SQL
 * only to a verified staging D1 database with Wrangler.
 *
 * Usage:
 *   node scripts/firebase-d1-import.mjs --input firebase-export.json --output firebase-playerstats-import.sql
 *   node scripts/firebase-d1-import.mjs --input firebase-export.json --dry-run
 */
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
function arg(name) {
  const i = args.indexOf(name);
  return i < 0 ? null : args[i + 1] || null;
}
function sql(value) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Non-finite number in export");
    return String(Math.trunc(value));
  }
  if (typeof value === "boolean") return value ? "1" : "0";
  return "'" + String(value).replace(/'/g, "''") + "'";
}
function count(value) {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(2_147_483_647, Math.trunc(n));
}
function cleanName(value, fallback) {
  const name = String(value ?? "").trim().replace(/[<>]/g, "").slice(0, 24);
  return name || fallback;
}
function normalizedName(value) {
  return String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
}
function nameKey(value) {
  return String(value ?? "").trim().toLowerCase().replace(/[.#$\[\]/]/g, "_") || "hrac";
}
function stableId(key) {
  return "legacy_" + createHash("sha256").update(key).digest("hex").slice(0, 32);
}
function isoDate(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  const d = new Date(n);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function buildMigrationSql(root, sourceBytes) {
  if (!root || typeof root !== "object" || Array.isArray(root)) {
    throw new Error("Export must be an object containing playerStats.");
  }
  const source = root.playerStats ?? root;
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    throw new Error("playerStats must be an object keyed by legacy player name.");
  }

  const checksum = createHash("sha256").update(sourceBytes).digest("hex");
  const importId = "firebase-playerStats-" + checksum.slice(0, 32);
  const records = [];
  const allNames = new Map();

  for (const [key, raw] of Object.entries(source)) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error("Invalid playerStats record: " + key);
    }
    const displayName = cleanName(raw.displayName, key.replace(/_/g, " ").slice(0, 24) || "Hráč");
    const norm = normalizedName(displayName);
    if (!norm) throw new Error("Player name cannot be normalized: " + key);
    if (allNames.has(norm) && allNames.get(norm) !== key) {
      throw new Error("Duplicate normalized player name: " + displayName);
    }
    const record = { key, displayName, normalized: norm, id: stableId("player:" + norm), raw };
    records.push(record);
    allNames.set(norm, key);
  }

  // Rivalry references can point to a player who has no own profile record.
  const rivalries = new Map();
  for (const record of records) {
    const sourceRivals = record.raw.rivalries && typeof record.raw.rivalries === "object"
      ? record.raw.rivalries : {};
    for (const [opponentKey, rival] of Object.entries(sourceRivals)) {
      if (!rival || typeof rival !== "object") continue;
      const opponentName = cleanName(rival.displayName, opponentKey.replace(/_/g, " ").slice(0, 24) || "Hráč");
      const opponentNorm = normalizedName(opponentName);
      if (!opponentNorm || opponentNorm === record.normalized) continue;
      if (!allNames.has(opponentNorm)) {
        allNames.set(opponentNorm, "rival:" + opponentKey);
        records.push({ key: opponentKey, displayName: opponentName, normalized: opponentNorm,
          id: stableId("player:" + opponentNorm), raw: {}, placeholder: true });
      }
      const opponent = records.find(x => x.normalized === opponentNorm);
      const low = record.normalized < opponent.normalized ? record : opponent;
      const high = low === record ? opponent : record;
      const pairKey = low.normalized + "|" + high.normalized;
      const ownIsLow = low === record;
      const candidate = {
        lowId: low.id, highId: high.id, lowNormalized: low.normalized, highNormalized: high.normalized,
        games: count(rival.games),
        lowWins: ownIsLow ? count(rival.wins) : count(rival.losses),
        highWins: ownIsLow ? count(rival.losses) : count(rival.wins),
        draws: count(rival.ties)
      };
      const previous = rivalries.get(pairKey);
      if (!previous || candidate.games > previous.games) rivalries.set(pairKey, candidate);
    }
  }

  const statements = ["-- Generated from a Firebase Realtime Database export; source is not modified.",
    "-- Import ID: " + importId, "PRAGMA foreign_keys = ON;", "BEGIN TRANSACTION;",
    `INSERT OR IGNORE INTO migration_imports (id,source,imported_records,failed_records,checksum,status) VALUES (${sql(importId)},'firebase:playerStats',${records.filter(x=>!x.placeholder).length},0,${sql(checksum)},'started');`];

  for (const p of records) {
    statements.push(`INSERT OR IGNORE INTO players (id,display_name,normalized_name,created_at,updated_at)
      SELECT ${sql(p.id)},${sql(p.displayName)},${sql(p.normalized)},strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE EXISTS (SELECT 1 FROM migration_imports WHERE id=${sql(importId)} AND status='started');`);
    if (p.placeholder) continue;
    const r = p.raw;
    const lastPlayed = isoDate(r.lastPlayed);
    statements.push(`INSERT INTO player_stats
      (player_id,games_played,games_won,total_points,best_score,current_streak,best_streak,total_correct,total_sabotages_used,total_rounds,updated_at)
      SELECT id,${count(r.gamesPlayed)},${count(r.wins)},${count(r.totalScore)},${count(r.bestScore)},0,${count(r.bestStreakEver)},${count(r.totalCorrect)},${count(r.totalSabotagesUsed)},0,COALESCE(${sql(lastPlayed)},strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      FROM players WHERE normalized_name=${sql(p.normalized)}
        AND EXISTS (SELECT 1 FROM migration_imports WHERE id=${sql(importId)} AND status='started')
      ON CONFLICT(player_id) DO UPDATE SET
        games_played=excluded.games_played,games_won=excluded.games_won,total_points=excluded.total_points,
        best_score=excluded.best_score,best_streak=excluded.best_streak,total_correct=excluded.total_correct,
        total_sabotages_used=excluded.total_sabotages_used,updated_at=excluded.updated_at;`);
    const categories = r.categoryCounts && typeof r.categoryCounts === "object" ? r.categoryCounts : {};
    for (const [category, played] of Object.entries(categories)) {
      if (!category.trim() || category.length > 60) continue;
      statements.push(`INSERT INTO player_category_stats (player_id,category,played,correct,points)
        SELECT id,${sql(category)},${count(played)},0,0 FROM players WHERE normalized_name=${sql(p.normalized)}
          AND EXISTS (SELECT 1 FROM migration_imports WHERE id=${sql(importId)} AND status='started')
        ON CONFLICT(player_id,category) DO UPDATE SET played=excluded.played;`);
    }
  }

  for (const r of rivalries.values()) {
    statements.push(`INSERT INTO rivalries (player_low_id,player_high_id,games_together,low_wins,high_wins,draws)
      SELECT (SELECT id FROM players WHERE normalized_name=${sql(r.lowNormalized)}),(SELECT id FROM players WHERE normalized_name=${sql(r.highNormalized)}),${r.games},${r.lowWins},${r.highWins},${r.draws}
      WHERE EXISTS (SELECT 1 FROM migration_imports WHERE id=${sql(importId)} AND status='started')
      ON CONFLICT(player_low_id,player_high_id) DO UPDATE SET
        games_together=excluded.games_together,low_wins=excluded.low_wins,
        high_wins=excluded.high_wins,draws=excluded.draws,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now');`);
  }

  statements.push(`UPDATE migration_imports SET status='completed',completed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
    WHERE id=${sql(importId)} AND status='started';`, "COMMIT;");
  return { sql: statements.join("\n\n") + "\n", importId, checksum,
    profiles: records.filter(x=>!x.placeholder).length,
    placeholderRivals: records.filter(x=>x.placeholder).length,
    rivalries: rivalries.size };
}

async function main() {
  const input = arg("--input");
  if (!input) throw new Error("Usage: node scripts/firebase-d1-import.mjs --input firebase-export.json [--output import.sql] [--dry-run]");
  const inputPath = resolve(input);
  const bytes = await readFile(inputPath);
  const root = JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, ""));
  const built = buildMigrationSql(root, bytes);
  console.log(JSON.stringify({input:basename(inputPath),...Object.fromEntries(
    ["importId","checksum","profiles","placeholderRivals","rivalries"].map(k=>[k,built[k]])),
    mode:args.includes("--dry-run")?"dry-run":"generate-sql"},null,2));
  if (args.includes("--dry-run")) return;
  const output = resolve(arg("--output") || "firebase-playerstats-import.sql");
  await writeFile(output,built.sql,{encoding:"utf8",flag:"wx"});
  console.log("SQL created: " + output + " (refuses to overwrite an existing file)");
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {\n  main().catch(error=>{console.error("Import preparation failed:",error.message);process.exitCode=1;});\n}
