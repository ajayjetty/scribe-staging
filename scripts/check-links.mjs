// L5: NO BROKEN LINK IN THE DOCUMENTS.
//
// Reads every Markdown file tracked by git and checks each link that points inside the repository: the
// file must exist, and when the link names a heading (#like-this) that heading must be in the file.
// Links to other sites are counted and NOT fetched: this check needs no network, so it cannot say whether
// an outside page is still there.
//
//   node scripts/check-links.mjs
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const files = execFileSync("git", ["ls-files", "-z", "*.md"], { encoding: "utf8" }).split("\0").filter(Boolean);
// How GitHub turns a heading into the name a link can point at.
const anchorOf = (heading) =>
  heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N} _-]/gu, "")
    .replace(/ /g, "-");
const headingsOf = (file) =>
  fs
    .readFileSync(file, "utf8")
    .split("\n")
    .filter((l) => /^#{1,6} /.test(l))
    .map((l) => anchorOf(l.replace(/^#{1,6} /, "").replace(/`/g, "")));

const problems = [];
let inside = 0,
  outside = 0;
for (const file of files) {
  let fenced = false;
  fs.readFileSync(file, "utf8")
    .split("\n")
    .forEach((line, i) => {
      if (line.startsWith("```")) fenced = !fenced;
      if (fenced) return;
      for (const m of line.matchAll(/\]\(([^)\s]+)\)/g)) {
        const to = m[1];
        if (/^[a-z][a-z0-9+.-]*:/i.test(to)) {
          outside++;
          continue;
        }
        inside++;
        const [rel, anchor] = to.split("#");
        const target = rel ? path.normalize(path.join(path.dirname(file), rel)) : file;
        if (!fs.existsSync(target)) problems.push(`${file}:${i + 1}: links to ${to}, and ${target} does not exist`);
        else if (anchor && target.endsWith(".md") && !headingsOf(target).includes(anchor))
          problems.push(`${file}:${i + 1}: links to ${to}, and ${target} has no heading "${anchor}"`);
      }
    });
}
if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\ncheck-links: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log(
  `check-links: ${files.length} Markdown files, ${inside} links inside the repository all resolve; ${outside} links to other sites were not fetched`,
);
