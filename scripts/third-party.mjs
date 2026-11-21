// I2: EVERY DEPENDENCY'S LICENCE IS KNOWN, ALLOWED, AND PUBLISHED.
//
// Reads package-lock.json: every package installed for running Scribe (not the ones only needed to develop
// it), with the licence its author declared. Fails when a licence is not on the list below, or when
// THIRD_PARTY_NOTICES.md is not exactly what this script writes today.
//
//   node scripts/third-party.mjs           check
//   node scripts/third-party.mjs --write   write THIRD_PARTY_NOTICES.md
//
// The licence is the one each package declares in its own package.json, as recorded by npm in the lock
// file. This script does not read licence texts and is not legal advice.
import fs from "node:fs";

// Licences that allow use in an MIT-licensed project that is given away. A new one must be read by a person and added here.
const ALLOWED = {
  MIT: "",
  ISC: "",
  "0BSD": "",
  "BSD-2-Clause": "",
  "BSD-3-Clause": "",
  "Apache-2.0": "",
  Unlicense: "",
  "(MIT AND Zlib)": "",
  "(MIT OR GPL-3.0)": "Offered under either licence. Scribe uses it under MIT.",
};

// Packages whose licence npm does not record in the lock file because they declare it in an older form.
// Each was read by hand in the package's own package.json at the version named, on 2026-11-21.
const READ_BY_HAND = {
  "busboy@1.6.0": "MIT",
  "streamsearch@1.1.0": "MIT",
};

const lock = JSON.parse(fs.readFileSync("package-lock.json", "utf8"));
const rows = [];
const problems = [];
for (const [where, p] of Object.entries(lock.packages)) {
  if (where === "" || p.dev) continue; // the project itself, and packages only needed to develop it
  const name = where.slice(where.lastIndexOf("node_modules/") + "node_modules/".length);
  const licence = p.license ?? READ_BY_HAND[`${name}@${p.version}`] ?? "";
  if (!(licence in ALLOWED))
    problems.push(`${name}@${p.version}: licence "${licence || "not declared"}" is not on the allowed list in scripts/third-party.mjs`);
  rows.push({ name, version: p.version, licence, note: ALLOWED[licence] ?? "" });
}
rows.sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
const unique = rows.filter((r, i) => i === 0 || r.name !== rows[i - 1].name || r.version !== rows[i - 1].version);

const counts = {};
for (const r of unique) counts[r.licence] = (counts[r.licence] ?? 0) + 1;
const text = [
  "# Third-party notices",
  "",
  "Scribe is released under the MIT licence (`LICENSE`). Running it installs packages from the list below (some only on certain systems). Each belongs to its authors and is used under the licence they declare. This file is written by `node scripts/third-party.mjs --write` from `package-lock.json`, and the build fails if it is out of date or if a package declares a licence that is not on the reviewed list in that script.",
  "",
  "The licence shown is the one each package declares. Nobody has read every licence text for this list, and it is not legal advice. Packages needed only to develop Scribe (tests, formatting, type checking) are not installed for running it and are not listed.",
  "",
  `${unique.length} packages: ${Object.entries(counts)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([l, n]) => `${l} ${n}`)
    .join(", ")}.`,
  "",
  "| Package | Version | Licence | Note |",
  "|---|---|---|---|",
  ...unique.map((r) => `| ${r.name} | ${r.version} | ${r.licence} | ${r.note} |`),
  "",
].join("\n");

if (process.argv.includes("--write")) {
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  fs.writeFileSync("THIRD_PARTY_NOTICES.md", text);
  console.log(`third-party: wrote ${unique.length} packages to THIRD_PARTY_NOTICES.md`);
  process.exit(0);
}
if (!fs.existsSync("THIRD_PARTY_NOTICES.md") || fs.readFileSync("THIRD_PARTY_NOTICES.md", "utf8") !== text)
  problems.push("THIRD_PARTY_NOTICES.md is not what the lock file gives today. Run: node scripts/third-party.mjs --write");
if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\nthird-party: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log(
  `third-party: ${unique.length} packages installed for running Scribe, every licence on the reviewed list, notices file current`,
);
