// A6: ONE WRITE PATH PER TABLE.
//
// Reads every piece of SQL in the product code (string and template literals in server/, scripts/ and
// eval/, and every call to insertSql) and finds each INSERT INTO, UPDATE and DELETE FROM. It fails when:
//   - a table is written from a file that is not its owner in quality/write-paths.json;
//   - a table created in migrations/ has no owner on that list, or the list names a table that does not exist;
//   - a statement's table name is worked out at run time in a file not allowed to do so;
//   - an owner on the list no longer writes its table (the list has gone stale).
//
//   node scripts/check-one-write-path.mjs          check
//   node scripts/check-one-write-path.mjs --list   print every write found, to review
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const list = JSON.parse(fs.readFileSync("quality/write-paths.json", "utf8"));
const owners = list.owners;
const runTime = { ...list.tableNamedAtRunTime, ...list.builder };

const files = [];
const walk = (dir) => {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (p.endsWith(".ts")) files.push(p);
  }
};
["server", "scripts", "eval"].forEach(walk);

// SQL keywords are written in capitals throughout this codebase and table names in lower case, which is
// what keeps "DO UPDATE SET" (no table) and prose such as "Update the note" out of the matches.
const WRITE = /\b(INSERT INTO|UPDATE|DELETE FROM)\s+([a-z_]+)\b/g;
const WRITE_THEN_HOLE = /\b(INSERT INTO|UPDATE|DELETE FROM)\s+$/;

const found = []; // { file, line, table } where table is null when named at run time
for (const file of files.sort()) {
  const src = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const at = (node) => src.getLineAndCharacterOfPosition(node.getStart(src)).line + 1;
  const scan = (text, node) => {
    for (const m of text.matchAll(WRITE)) found.push({ file, line: at(node), table: m[2] });
  };
  const visit = (node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) scan(node.text, node);
    else if (ts.isTemplateExpression(node)) {
      const parts = [node.head, ...node.templateSpans.map((s) => s.literal)];
      parts.forEach((part, i) => {
        scan(part.text, node);
        if (i < parts.length - 1 && WRITE_THEN_HOLE.test(part.text)) found.push({ file, line: at(node), table: null });
      });
    } else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "insertSql") {
      const first = node.arguments[0];
      found.push({ file, line: at(node), table: first && ts.isStringLiteral(first) ? first.text : null });
    }
    ts.forEachChild(node, visit);
  };
  visit(src);
}

if (process.argv.includes("--list")) {
  for (const w of found) console.log(`${w.file}:${w.line}  ${w.table ?? "(table named at run time)"}`);
  process.exit(0);
}

const created = new Set();
for (const f of fs.readdirSync("migrations"))
  for (const m of fs.readFileSync(path.join("migrations", f), "utf8").matchAll(/CREATE TABLE (?:IF NOT EXISTS )?([a-z_]+)/g))
    created.add(m[1]);
created.add("schema_migrations"); // created by server/db.ts before the first migration runs

const problems = [];
for (const t of created) if (!owners[t]) problems.push(`table ${t} has no owner in quality/write-paths.json`);
for (const t of Object.keys(owners))
  if (!created.has(t)) problems.push(`quality/write-paths.json names table ${t}, which no migration creates`);
for (const w of found) {
  if (w.table === null) {
    if (!runTime[w.file])
      problems.push(`${w.file}:${w.line}: writes a table whose name is worked out at run time, and the file is not allowed to`);
  } else if (!owners[w.table]) problems.push(`${w.file}:${w.line}: writes ${w.table}, which is not a table on the list`);
  else if (owners[w.table] !== w.file)
    problems.push(`${w.file}:${w.line}: writes ${w.table}. Only ${owners[w.table]} may. Call a function there instead`);
}
for (const [t, owner] of Object.entries(owners)) {
  const direct = found.some((w) => w.table === t && w.file === owner);
  const viaRunTime = runTime[owner] && found.some((w) => w.table === null && w.file === owner);
  if (!direct && !viaRunTime)
    problems.push(`${owner} is listed as the owner of ${t} but does not write it. Update quality/write-paths.json`);
}
for (const f of Object.keys(runTime))
  if (!found.some((w) => w.table === null && w.file === f))
    problems.push(`${f} is allowed a table named at run time but has none. Remove it from the list`);

if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\ncheck-one-write-path: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log(
  `check-one-write-path: ${found.length} writes in ${new Set(found.map((w) => w.file)).size} files, ${created.size} tables, each written from one file`,
);
