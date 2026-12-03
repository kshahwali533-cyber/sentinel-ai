import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const verifier = path.join(root, "scripts", "verify-supabase-backup.sh");

async function fixture(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "sentinel-backup-check-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const [name, content] of Object.entries({
    "roles.sql": "CREATE ROLE backup_test;\n",
    "schema.sql": "CREATE TABLE backup_test (id integer);\n",
    "data.sql": "INSERT INTO backup_test VALUES (1);\n"
  })) {
    await writeFile(path.join(dir, name), content, { mode: 0o600 });
  }
  execFileSync("sha256sum", ["roles.sql", "schema.sql", "data.sql"], { cwd: dir, stdio: "pipe" })
    .toString();
  const sums = execFileSync("sha256sum", ["roles.sql", "schema.sql", "data.sql"], { cwd: dir });
  await writeFile(path.join(dir, "SHA256SUMS"), sums, { mode: 0o600 });
  return dir;
}

test("accepts three complete SQL exports with matching checksums", async (t) => {
  const dir = await fixture(t);
  const result = spawnSync("bash", [verifier, dir], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /integrity verified/);
});

test("rejects a modified SQL export", async (t) => {
  const dir = await fixture(t);
  await writeFile(path.join(dir, "data.sql"), "ALTER TABLE changed;\n");
  const result = spawnSync("bash", [verifier, dir], { encoding: "utf8" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /checksum verification failed/);
});

test("rejects missing export files", async (t) => {
  const dir = await fixture(t);
  await rm(path.join(dir, "roles.sql"));
  const result = spawnSync("bash", [verifier, dir], { encoding: "utf8" });
  assert.notEqual(result.status, 0);
});

test("rejects a backup directory inside the repository", async () => {
  const dir = path.join(root, ".backup-verifier-test");
  await mkdir(dir, { recursive: true });
  try {
    for (const name of ["roles.sql", "schema.sql", "data.sql"]) {
      await writeFile(path.join(dir, name), "fixture\n");
    }
    const sums = execFileSync("sha256sum", ["roles.sql", "schema.sql", "data.sql"], { cwd: dir });
    await writeFile(path.join(dir, "SHA256SUMS"), sums);
    const result = spawnSync("bash", [verifier, dir], { encoding: "utf8" });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /inside the Git working tree/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
