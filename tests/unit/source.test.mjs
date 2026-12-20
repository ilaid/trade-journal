// Source-level checks that no amount of unit testing of behaviour would catch.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// Resolved from the project root the runner sets, not from this file: the
// runner bundles each test into a temp dir, where a relative URL means nothing.
const SRC = join(process.env.TM_ROOT || process.cwd(), "src");

const walk = (dir) =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

let pass = 0, fail = 0;
const is = (name, ok, detail) => {
  console.log(`${ok ? "PASS " : "FAIL "} ${name}${ok || !detail ? "" : ` — ${detail}`}`);
  ok ? pass++ : fail++;
};

// JSX text is not a string literal: "\u05d0" between tags renders as the six
// characters, not as Hebrew. This shipped once, in the import dialog.
const offenders = [];
for (const file of walk(SRC).filter((f) => f.endsWith(".jsx"))) {
  readFileSync(file, "utf8")
    .split("\n")
    .forEach((line, i) => {
      if (!/\\u[0-9a-fA-F]{4}/.test(line)) return;
      // A literal escape is fine inside quotes or a template; only bare JSX
      // text is broken. Strip every quoted run and see if any escape survives.
      const outside = line.replace(/"(?:[^"\\]|\\.)*"/g, "").replace(/'(?:[^'\\]|\\.)*'/g, "").replace(/`(?:[^`\\]|\\.)*`/g, "");
      if (/\\u[0-9a-fA-F]{4}/.test(outside)) offenders.push(`${file.replace(SRC, "src")}:${i + 1}`);
    });
}
is("no \\uXXXX escapes sitting in JSX text", offenders.length === 0, offenders.join(", "));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
