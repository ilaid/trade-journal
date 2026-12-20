// Run every file in tests/unit.
//
// The library code under test uses Vite's extensionless imports ("./calc"),
// which Node's ESM resolver refuses, so each test is bundled first and the
// bundle is what runs. Bundles land in the system temp dir, never in the repo.
import { execFileSync } from "node:child_process";
import { readdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const unitDir = join(here, "unit");
const root = join(here, "..");
const out = mkdtempSync(join(tmpdir(), "tm-unit-"));

const files = readdirSync(unitDir).filter((f) => f.endsWith(".test.mjs")).sort();
let failed = 0;

for (const f of files) {
  console.log(`\n\u2500\u2500 ${f} \u2500\u2500`);
  const bundle = join(out, f.replace(/\.mjs$/, ".bundle.mjs"));
  try {
    execFileSync(
      "npx",
      ["esbuild", join(unitDir, f), "--bundle", "--platform=node", "--format=esm", `--outfile=${bundle}`, "--log-level=error"],
      { stdio: ["ignore", "inherit", "inherit"], cwd: root }
    );
    execFileSync("node", [bundle], { stdio: ["ignore", "inherit", "inherit"], cwd: root, env: { ...process.env, TM_ROOT: root } });
  } catch {
    failed++;
  }
}

rmSync(out, { recursive: true, force: true });
console.log(failed ? `\n\u2717 ${failed}/${files.length} test files failed` : `\n\u2713 all ${files.length} test files passed`);
process.exit(failed ? 1 : 0);
