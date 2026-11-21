// B2: ESCAPES FROM THE TYPE SYSTEM ARE COUNTED AND DO NOT GROW.
//
// Counts, in every TypeScript file of the product, its scripts, its evaluation and its tests: each use of
// the type `any`, each `as unknown as` cast, and each comment that switches the type checker off for a line
// (@ts-ignore, @ts-expect-error). The total is held in quality/type-escapes.json. More than recorded fails
// the build: either remove the new escape or raise the number there on purpose, with the reason. Fewer also
// fails, so the recorded number is lowered and the gain is kept.
//
//   node scripts/check-type-escapes.mjs          check
//   node scripts/check-type-escapes.mjs --list   print the count per file
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const files = [];
const walk = (dir) => {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (p.endsWith(".ts")) files.push(p);
  }
};
["server", "scripts", "eval", "tests"].forEach(walk);

const per = {};
let total = 0;
for (const file of files.sort()) {
  const text = fs.readFileSync(file, "utf8");
  const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  let n = 0;
  const visit = (node) => {
    if (node.kind === ts.SyntaxKind.AnyKeyword) n++;
    // `x as unknown as T`: an `as` whose inner expression is itself `as unknown`.
    if (ts.isAsExpression(node) && ts.isAsExpression(node.expression) && node.expression.type.kind === ts.SyntaxKind.UnknownKeyword) n++;
    ts.forEachChild(node, visit);
  };
  visit(src);
  n += (text.match(/@ts-ignore|@ts-expect-error/g) ?? []).length;
  if (n) per[file] = n;
  total += n;
}

if (process.argv.includes("--list")) {
  for (const [f, n] of Object.entries(per).sort((a, b) => b[1] - a[1])) console.log(`${String(n).padStart(3)}  ${f}`);
  console.log(`${String(total).padStart(3)}  in all`);
  process.exit(0);
}

const recorded = JSON.parse(fs.readFileSync("quality/type-escapes.json", "utf8"));
if (total > recorded.count) {
  console.error(
    `check-type-escapes: ${total} escapes from the type system, and ${recorded.count} are recorded. Remove the new one, or raise the number in quality/type-escapes.json and say why.`,
  );
  process.exit(1);
}
if (total < recorded.count) {
  console.error(
    `check-type-escapes: ${total} escapes, fewer than the ${recorded.count} recorded. Lower the number in quality/type-escapes.json to ${total} so the gain is kept.`,
  );
  process.exit(1);
}
console.log(`check-type-escapes: ${total} escapes from the type system in ${Object.keys(per).length} files, the number recorded`);
