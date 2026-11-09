import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const configs = ["worker/wrangler.toml", "worker/wrangler.staging.toml"];
const PLACEHOLDER = "CREATE_D1_DATABASE_FIRST";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const databaseIds = new Map();

for (const path of configs) {
  test(path + " declares valid D1 and Durable Object bindings", () => {
    const source = readFileSync(path, "utf8");
    const lines = source.split(/\r?\n/);
    const hasLine = (line) => lines.includes(line);

    assert.equal(source.includes("\\n"), false, "TOML must contain real line breaks");
    assert.ok(hasLine("[[d1_databases]]"));
    assert.ok(hasLine('binding = "DB"'));
    assert.ok(lines.some(line => /^database_name = "[^"]+"$/.test(line)));
    assert.ok(hasLine('migrations_dir = "migrations"'));
    assert.equal(existsSync("worker/migrations"), true);

    const id = lines.find(line => line.startsWith("database_id = "))?.match(/^database_id = "([^"]+)"$/)?.[1];
    assert.ok(id, "D1 database_id must be explicitly declared");
    assert.ok(id === PLACEHOLDER || UUID.test(id),
      "database_id must be the documented setup placeholder or a valid Cloudflare D1 UUID");
    databaseIds.set(path, id);

    assert.ok(hasLine("[[durable_objects.bindings]]"));
    assert.ok(hasLine('name = "GAME_ROOMS"'));
    assert.ok(hasLine('class_name = "GameRoom"'));
    assert.ok(hasLine("[[migrations]]"));
    assert.ok(hasLine('new_sqlite_classes = ["GameRoom"]'));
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
