/**
 * Changes a person makes to a filled form before it is sent, from a review screen such as Lookly's.
 *
 * `set` writes values into the page and nothing else, so the plan still holds the old value and the
 * submit guard (`verifyIntended`) refuses the form: the page no longer shows what was planned. An
 * amendment writes the person's value into the page AND into the plan, so every later check compares
 * the page with what the person chose. Nothing here loosens a check: the form is read back afterwards
 * and `isReady` decides as before.
 *
 * Nothing here touches the browser, so every rule is tested offline.
 */
import { z } from "zod";
import { FieldKind, type FillPlan } from "../forms/fields.js";
import type { Resolution } from "../answers/memory.js";

export const Amendment = z.object({
  selector: z.string().min(1),
  kind: FieldKind,
  /** What goes in the box. For a select or a radio: the option's value, as the dump lists it. */
  value: z.string(),
  /** For a select or a radio: the option's label, which is what the page shows once it is picked. */
  optionLabel: z.string().nullable().default(null),
});
export type Amendment = z.infer<typeof Amendment>;
export const Amendments = z.array(Amendment).min(1);

/** The plan key the person's own answers are recorded under. */
export const PERSON_KEY = "person";

/**
 * A question about the right to work is never answered from a review screen: it is one answer per
 * country, in the profile. The same rule holds the dashboard.
 */
const WORK_AUTH_KEYS = new Set(["work_authorization_country", "authorized_to_work", "requires_sponsorship", "work_authorization_statement"]);
const WORK_AUTH_WORDS = /authori[sz]ed to work|work authori[sz]ation|right to work|sponsor|\bvisa\b|immigration|citizenship status/i;

export function refusesAmendment(field: Pick<FillPlan["fields"][number], "key" | "label">): string | null {
  if (WORK_AUTH_KEYS.has(field.key) || WORK_AUTH_WORDS.test(field.label)) return "work authorization comes from your profile, one answer per country. Change it there: /profile";
  return null;
}

export type AmendResult = { plan: FillPlan; resolution: Resolution | undefined; refused: { selector: string; why: string }[]; applied: Amendment[] };

/**
 * The plan and the resolution once the person's values are in them. A selector the plan does not
 * know is refused: the review screen may be older than the page.
 */
export function amendPlan(plan: FillPlan, resolution: Resolution | undefined, amendments: Amendment[]): AmendResult {
  const next: FillPlan = structuredClone(plan);
  const refused: AmendResult["refused"] = [];
  const applied: Amendment[] = [];
  for (const a of amendments) {
    const field = next.fields.find((f) => f.selector === a.selector);
    if (!field) {
      refused.push({ selector: a.selector, why: "the form no longer has this field. Read it again" });
      continue;
    }
    const no = refusesAmendment(field);
    if (no) {
      refused.push({ selector: a.selector, why: no });
      continue;
    }
    field.action = "fill";
    field.key = PERSON_KEY;
    field.value = a.value;
    field.optionLabel = a.optionLabel;
    field.confidence = 1;
    field.note = "set by you in review";
    const fill = { selector: a.selector, kind: a.kind, value: a.value, ...(a.optionLabel ? { picked: a.optionLabel } : {}) };
    const at = next.fills.findIndex((f) => f.selector === a.selector);
    if (at >= 0) next.fills[at] = fill;
    else next.fills.push(fill);
    // The person answered it, so it is no longer open for the writer.
    next.drafts = next.drafts.filter((x) => x.selector !== a.selector);
    next.reviews = next.reviews.filter((x) => x.selector !== a.selector);
    applied.push(a);
  }
  // An answer the writer gave for a field the person changed would be compared with the page by the submit guard. The person's value replaces it.
  const changed = new Map(applied.map((a) => [a.selector, a.value]));
  const nextResolution = resolution ? { ...resolution, answers: resolution.answers.map((x) => (changed.has(x.selector) ? { ...x, value: changed.get(x.selector) as string, reusable: false } : x)) } : resolution;
  return { plan: next, resolution: nextResolution, refused, applied };
}
