/** Admin pages: templates, people, settings, note formats, model use, and the audit trail. */
import { env } from "../env";
import { audit, changed } from "../audit";
import { hashPassword, MIN_PASSWORD } from "../auth";
import { addFormat, removeFormat } from "../formats";
import { NotFound, NotValid, parseFormat } from "../kinds";
import {
  createPerson,
  removePerson,
  setConsentReminder,
  setModelCallLimit,
  setRecordingRule,
  setSecondApprovalKinds,
  setVocabulary,
} from "../people";
import { addTemplate, FIELDS, getTemplate, mapTemplate, TEMPLATE_KINDS, type TemplateKind } from "../paperwork";
import { allowance } from "../modelCalls";
import * as pages from "../views/pages";
import { id, type Routes } from "./context";

export function register(c: Routes): void {
  const { db, get, post, walled, show, flashTo, only, upload } = c;
  // ── Admin: templates, people, audit trail ──
  get("/templates", async (req, res) => {
    only(req.user!, "admin");
    const rows = await walled(req, (q) => q("SELECT id, name, kind, file_type, blank_map FROM form_templates ORDER BY id"));
    await show(req, res, "Templates", pages.templatesPage(rows, req.session!.csrf));
  });
  post(
    "/templates",
    async (req, res) => {
      if (!req.file) throw new NotValid("Choose a Word (.docx) file or a PDF form.");
      const tid = await walled(req, (q, u) =>
        addTemplate(q, u, String(req.body.name ?? ""), req.body.kind as TemplateKind, req.file!.buffer),
      );
      flashTo(res, `/templates/${tid}`, "Template added. Check which field fills each blank.");
    },
    upload.single("file"),
  );
  get("/templates/:id", async (req, res) => {
    only(req.user!, "admin");
    const t = await walled(req, (q) => getTemplate(q, id(req.params.id)));
    await show(req, res, t.name, pages.templatePage(t, req.session!.csrf));
  });
  post("/templates/:id", async (req, res) => {
    const map: Record<string, string> = {},
      names: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.body as Record<string, string>)) {
      const m = k.match(/^token(\d+)$/);
      if (m && req.body[`field${m[1]}`] && FIELDS[req.body[`field${m[1]}`]]) map[v] = req.body[`field${m[1]}`];
      if (m) names[v] = String(req.body[`name${m[1]}`] ?? "");
    }
    const tid = id(req.params.id);
    await walled(req, (q, u) => mapTemplate(q, u, tid, map, names));
    flashTo(res, `/templates/${tid}`, "Map saved.");
  });
  get("/team", async (req, res) => {
    only(req.user!, "admin");
    const rows = await walled(req, (q) =>
      q("SELECT id, name, email, role, credentials, removed_at FROM users ORDER BY removed_at NULLS FIRST, name"),
    );
    await show(req, res, "People", pages.teamPage(rows, req.user!, req.session!.csrf, MIN_PASSWORD));
  });
  post("/team", async (req, res) => {
    only(req.user!, "admin");
    const { name, email, role, credentials, password } = req.body as Record<string, string>;
    if (!name?.trim() || !/^\S+@\S+\.\S+$/.test(email ?? "")) throw new NotValid("A name and an email address are needed.");
    if (!["admin", "clinician", "staff"].includes(role)) throw new NotValid("Pick a role.");
    if ((password ?? "").length < MIN_PASSWORD) throw new NotValid(`The password needs at least ${MIN_PASSWORD} characters.`);
    const hash = await hashPassword(password);
    try {
      await walled(req, async (q, u) => {
        const personId = await createPerson(q, {
          orgId: u.orgId,
          email,
          name,
          credentials: credentials ?? null,
          role: role as "admin" | "clinician" | "staff",
          passwordHash: hash,
        });
        await audit(q, u, "add_user", { kind: "user", id: personId }, role);
      });
    } catch (e) {
      if (String((e as { code?: string }).code) === "23505") throw new NotValid("That email address is already in use.");
      throw e;
    }
    flashTo(res, "/team", "Person added.");
  });
  post("/team/:id/remove", async (req, res) => {
    only(req.user!, "admin");
    const uid = id(req.params.id);
    if (uid === req.user!.id) throw new NotValid("You cannot remove yourself.");
    await walled(req, async (q, u) => {
      // Nobody by that number here, or already removed: say so. Never "Person removed" for a removal that did not happen.
      if (!(await removePerson(q, uid))) throw new NotFound("That person was not found, or was already removed.");
      await audit(q, u, "remove_user", { kind: "user", id: uid }, undefined, [{ field: "removed", before: false, after: true }]);
    });
    flashTo(res, "/team", "Person removed. They can no longer sign in. What they signed stays on record.");
  });
  get("/settings", async (req, res) => {
    only(req.user!, "admin");
    const org = (
      await walled(req, (q) =>
        q(
          "SELECT name, address, phone, recording_policy, recording_keep_days, vocabulary, consent_reminder, second_approval_kinds FROM orgs WHERE id = current_org_id()",
        ),
      )
    )[0];
    await show(req, res, "Settings", pages.settingsPage(org, req.session!.csrf, env.keepRecordings));
  });
  post("/settings/recordings", async (req, res) => {
    only(req.user!, "admin");
    const policy = String(req.body.policy);
    const days = policy === "days" ? Number(req.body.days) : null;
    if (!["never", "days", "keep"].includes(policy) || (policy === "days" && (!Number.isInteger(days) || days! < 1 || days! > 3650)))
      throw new NotValid("Pick a rule, and for a number of days give a whole number from 1 to 3650.");
    await walled(req, async (q, u) => {
      const before = (await q("SELECT recording_policy, recording_keep_days FROM orgs WHERE id = current_org_id()"))[0];
      await setRecordingRule(q, policy, days);
      await audit(
        q,
        u,
        "change_settings",
        undefined,
        `recordings: ${policy}${days ? ` ${days} days` : ""}`,
        changed(before, { recording_policy: policy, recording_keep_days: days }, ["recording_policy", "recording_keep_days"]),
      );
    });
    flashTo(res, "/settings", "Saved.");
  });
  post("/settings/second-approval", async (req, res) => {
    only(req.user!, "admin");
    const kinds = TEMPLATE_KINDS.filter((k) => req.body[`kind_${k}`] === "1");
    await walled(req, async (q, u) => {
      const before = (await q("SELECT second_approval_kinds FROM orgs WHERE id = current_org_id()"))[0];
      await setSecondApprovalKinds(q, kinds);
      await audit(
        q,
        u,
        "change_settings",
        undefined,
        "second approver",
        changed(before, { second_approval_kinds: kinds }, ["second_approval_kinds"]),
      );
    });
    flashTo(res, "/settings", "Saved.");
  });
  post("/settings/consent", async (req, res) => {
    only(req.user!, "admin");
    const words = String(req.body.consent ?? "").trim();
    if (words.length > 600) throw new NotValid(`The reminder is ${words.length} characters. Keep it to 600 so it fits beside the button.`);
    if (!words) throw new NotValid("Write the reminder your organisation wants shown beside the record button.");
    await walled(req, async (q, u) => {
      const before = (await q("SELECT consent_reminder FROM orgs WHERE id = current_org_id()"))[0];
      await setConsentReminder(q, words);
      await audit(
        q,
        u,
        "change_settings",
        undefined,
        "recording reminder",
        changed(before, { consent_reminder: words }, ["consent_reminder"]),
      );
    });
    flashTo(res, "/settings", "Reminder saved.");
  });
  post("/settings/vocabulary", async (req, res) => {
    only(req.user!, "admin");
    const list = String(req.body.vocabulary ?? "")
      .replace(/\r/g, "")
      .split("\n")
      .map((t) => t.trim())
      .filter(Boolean);
    if (list.length > 500) throw new NotValid(`The word list has ${list.length} entries. Keep it to 500.`);
    const words = list.join("\n");
    await walled(req, async (q, u) => {
      const before = (await q("SELECT vocabulary FROM orgs WHERE id = current_org_id()"))[0];
      await setVocabulary(q, words);
      await audit(q, u, "change_settings", undefined, "word list", changed(before, { vocabulary: words }, ["vocabulary"]));
    });
    flashTo(res, "/settings", "Word list saved.");
  });
  get("/formats", async (req, res) => {
    only(req.user!, "admin");
    const rows = await walled(req, (q) => q("SELECT id, label, sections FROM note_formats WHERE removed_at IS NULL ORDER BY label"));
    await show(req, res, "Note formats", pages.formatsPage(rows, req.session!.csrf));
  });
  post("/formats", async (req, res) => {
    only(req.user!, "admin");
    const def = parseFormat(String(req.body.label ?? ""), String(req.body.sections ?? ""));
    await walled(req, async (q, u) => {
      const formatId = await addFormat(q, { orgId: u.orgId, label: def.label, sections: def.sections, createdBy: u.id });
      await audit(q, u, "add_format", undefined, `${def.label} (${formatId})`);
    });
    flashTo(res, "/formats", "Format added. Clinicians can pick it when they draft a note.");
  });
  post("/formats/:id/remove", async (req, res) => {
    only(req.user!, "admin");
    await walled(req, async (q, u) => {
      const label = await removeFormat(q, id(req.params.id));
      if (label === null) throw new NotFound("That format was not found.");
      await audit(q, u, "remove_format", undefined, label);
    });
    flashTo(res, "/formats", "Format removed. Notes already drafted in it keep it.");
  });
  get("/model-use", async (req, res) => {
    only(req.user!, "admin");
    const rows = await walled(req, (q) =>
      q(
        "SELECT c.*, c.at::text AS at, u.name AS user_name FROM model_calls c JOIN users u ON u.id = c.user_id ORDER BY c.id DESC LIMIT 300",
      ),
    );
    await show(req, res, "Model use", pages.modelUsePage(rows, await allowance(db, req.user!.orgId), req.session!.csrf));
  });
  post("/model-use/limit", async (req, res) => {
    only(req.user!, "admin");
    const raw = String(req.body.limit ?? "").trim();
    const limit = raw === "" ? null : Number(raw);
    if (limit !== null && (!Number.isInteger(limit) || limit < 0))
      throw new NotValid("The limit is a whole number, or empty for no limit.");
    await walled(req, async (q, u) => {
      const before = (await q("SELECT monthly_model_call_limit FROM orgs WHERE id = current_org_id()"))[0];
      await setModelCallLimit(q, limit);
      await audit(
        q,
        u,
        "set_model_limit",
        undefined,
        limit === null ? "no limit" : `${limit} calls a month`,
        changed(before, { monthly_model_call_limit: limit }, ["monthly_model_call_limit"]),
      );
    });
    flashTo(res, "/model-use", "Limit saved.");
  });
  get("/audit", async (req, res) => {
    only(req.user!, "admin");
    const rows = await walled(req, async (q, u) => {
      await audit(q, u, "view_audit");
      return q(
        "SELECT e.*, e.at::text AS at, u.name AS user_name FROM audit_events e LEFT JOIN users u ON u.id = e.user_id ORDER BY e.id DESC LIMIT 500",
      );
    });
    await show(req, res, "Audit trail", pages.auditPage(rows));
  });
}
