import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const configs = ["worker/wrangler.toml", "worker/wrangler.staging.toml"];
const PLACEHOLDER = "CREATE_D1_DATABASE_FIRST";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const databaseIds = new Map();

for (const path of configs) {
  test(path + " declares a valid D1 binding and migration directory", () => {
    const source = readFileSync(path, "utf8");
    assert.equal(source.includes("\\n"), false, "TOML must contain real line breaks");
    assert.match(source, /^\\[\\[d1_databases\\]\\]$/m);
    assert.match(source, /^binding = "DB"$/m);
    assert.match(source, /^database_name = "[^"]+"$/m);
    assert.match(source, /^migrations_dir = "migrations"$/m);
    assert.equal(existsSync("worker/migrations"), true);

    const id = source.match(/^database_id = "([^"]+)"$/m)?.[1];
    assert.ok(id, "D1 database_id must be explicitly declared");
    assert.ok(id === PLACEHOLDER || UUID.test(id),
      "database_id must be the documented setup placeholder or a valid Cloudflare D1 UUID");
    databaseIds.set(path, id);

    assert.match(source, /^\\[\\[durable_objects\\.bindings\\]\\]$/m);
    assert.match(source, /^name = "GAME_ROOMS"$/m);
    assert.match(source, /^class_name = "GameRoom"$/m);
    assert.match(source, /^\\[\\[migrations\\]\\]$/m);
    assert.match(source, /^new_classes = \\["GameRoom"\\]$/m);
  });
}

test("production and staging use separate D1 databases once provisioned", () => {
  const production = databaseIds.get("worker/wrangler.toml");
  const staging = databaseIds.get("worker/wrangler.staging.toml");
  if (production && staging && production !== PLACEHOLDER && staging !== PLACEHOLDER) {
    assert.notEqual(production, staging,
      "Production and staging must not share a D1 database");
  }
});
