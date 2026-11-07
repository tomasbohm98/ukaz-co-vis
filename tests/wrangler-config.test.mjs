import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

for (const path of ["worker/wrangler.toml", "worker/wrangler.staging.toml"]) {
  test(path + " declares a valid D1 binding and migration directory", () => {
    const source = readFileSync(path, "utf8");
    assert.equal(source.includes("\\n"), false, "TOML must contain real line breaks");
    assert.match(source, /^\[\[d1_databases\]\]$/m);
    assert.match(source, /^binding = "DB"$/m);
    assert.match(source, /^migrations_dir = "migrations"$/m);
    assert.match(source, /^database_id = "CREATE_D1_DATABASE_FIRST"$/m);
    assert.equal(existsSync("worker/migrations"), true);
  });
}
