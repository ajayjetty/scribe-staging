/** Typed records: each contract matches its table, and a value that does not fit is refused, never stored loose. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { world, type World } from "./helpers";
import { COLUMN_TYPE, FORMATS, KINDS, NOTE_FORMATS, parseKind, sectionForPart, type Field } from "../server/kinds";

let w: World;
beforeAll(async () => {
  w = await world();
});
afterAll(async () => {
  await w.db.close();
});

describe("typed records", () => {
  it("every field of every contract is a real column of the right type", async () => {
    const cols = await w.db.q("SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public'");
    for (const kind of Object.values(KINDS)) {
      for (const f of Object.values(kind.fields) as Field[]) {
        const col = cols.find((c) => c.table_name === kind.table && c.column_name === f.column);
        expect(col, `${kind.table}.${f.column}`).toBeTruthy();
        expect(COLUMN_TYPE[f.type], `${kind.table}.${f.column}`).toContain(col!.data_type);
      }
    }
  });

  it("the database refuses a choice that the contract does not list", async () => {
    await expect(
      w.db.q("INSERT INTO patients (org_id, record_number, given_name, family_name, sex) VALUES ($1, 'T-9', 'Made', 'Up', 'purple')", [
        w.orgA,
      ]),
    ).rejects.toThrow(/check constraint/i);
  });

  it("stores a value that was not stated as empty, never a guess", () => {
    const p = parseKind("patient", { recordNumber: "T-1", givenName: "Made", familyName: "Up", dateOfBirth: "", sex: undefined });
    expect(p).toMatchObject({ record_number: "T-1", date_of_birth: null, sex: null, phone: null, insurer_name: null });
  });

  it("refuses a missing required field, a bad date, a bad number and a bad choice", () => {
    expect(() => parseKind("patient", { givenName: "Made", familyName: "Up" })).toThrow(/Record number is needed/);
    expect(() => parseKind("patient", { recordNumber: "T", givenName: "M", familyName: "U", dateOfBirth: "12/03/1984" })).toThrow(
      /YYYY-MM-DD/,
    );
    expect(() => parseKind("medication", { name: "example", doseValue: "lots" })).toThrow(/Current dose/);
    expect(() => parseKind("vital", { kind: "mood", value: 1, unit: "bpm" })).toThrow(/Kind/);
  });

  it("reads numbers typed into a form as numbers", () => {
    expect(parseKind("medication", { name: "example", doseValue: "500", doseUnit: "mg" })).toMatchObject({
      dose_value: 500,
      dose_unit: "mg",
      route: null,
    });
  });

  it("the database allows exactly the note formats the code lists", async () => {
    const def = (await w.db.q("SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conname = 'notes_format_check'"))[0]
      .d as string;
    expect([...def.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort()).toEqual([...NOTE_FORMATS].sort());
    expect(def).toContain("^custom:[0-9]+$"); // or an organisation's own format
  });

  it("every note format has an assessment and a plan, and every part lands in one of its sections", () => {
    for (const f of NOTE_FORMATS) {
      const keys = FORMATS[f].sections.map((s) => s.key);
      for (const part of ["history", "exam", "assessment", "plan"] as const) expect(keys).toContain(sectionForPart(f, part));
      expect(FORMATS[f].sections.some((s) => s.part === "assessment")).toBe(true);
      expect(FORMATS[f].sections.some((s) => s.part === "plan")).toBe(true);
    }
  });
});
