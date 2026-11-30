/** Task 67: every example in docs/templates/README.md is a template Scribe accepts, and the names it lists are really mapped. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { within, world, type World } from "./helpers";
import { makeDocx } from "../server/docxBuild";
import { addTemplate, getTemplate } from "../server/paperwork";
import type { User } from "../server/notes";

const PAGE = readFileSync("docs/templates/README.md", "utf8");
const examples = [...PAGE.matchAll(/## ([^\n]+)\n\n```template\n([\s\S]*?)```/g)].map((m) => ({
  name: m[1],
  lines: m[2].trim().split("\n"),
}));
let w: World, admin: User;
beforeAll(async () => {
  w = await world();
  admin = await w.user(w.orgA, "admin");
});
afterAll(() => w.db.close());

describe("the template library page", () => {
  it("holds three examples, each accepted as written with every bracketed blank mapped", async () => {
    expect(examples).toHaveLength(3);
    for (const e of examples) {
      const file = makeDocx(e.lines.map((text) => ({ text })));
      const id = await within(w, w.orgA, (q) => addTemplate(q, admin, e.name, "other", file));
      const t = await within(w, w.orgA, (q) => getTemplate(q, id));
      expect(t.tokens.length, e.name).toBeGreaterThan(5);
      if (e.lines.some((l) => l.includes("[")))
        expect(
          t.tokens.filter((x) => !t.blank_map[x]),
          e.name,
        ).toEqual([]);
    }
  });

  it("lists only names that really are mapped", async () => {
    const section = PAGE.split("## Names mapped for you")[1].split("\n## ")[0];
    const names = [...section.matchAll(/`(\[[^\]]+\])`/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(25);
    const id = await within(w, w.orgA, (q) => addTemplate(q, admin, "All names", "other", makeDocx(names.map((text) => ({ text })))));
    const t = await within(w, w.orgA, (q) => getTemplate(q, id));
    expect(names.filter((n) => !t.blank_map[n])).toEqual([]);
  });
});
