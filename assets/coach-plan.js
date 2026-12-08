// Dated workout changes published by the evening AI review. Only public training fields are allowed:
// the detailed reasoning and any health indicators stay out of the repository.
export const coachReasons = {load:"איזון עומס", recovery:"זמן להתאוששות", fitness:"התאמה לכושר הנוכחי"};
export const coachEfforts = {easy:"בריצה קלה", steady:"בקצב יציב", marathon:"במאמץ מרתון"};
const kinds = new Set(["easy","recovery","long","quality","rest"]);
const fields = new Set(["decidedOn","reason","km","kind","text","profile","splits"]);
// Splits at steady or marathon effort need a profile that shows those paces on the card.
const effortProfiles = {steady:new Set(["finishSteady"]), marathon:new Set(["marathon","longMarathon","rehearsal","longChosen","chosen"])};
const weeklyCeiling = 150;

const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);
const isDay = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().startsWith(value);
const isTenths = value => Number.isFinite(value) && Math.abs(Math.round(value*10)-value*10) < 1e-9;
const dayAfter = (key, count) => {
  const date = new Date(`${key}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate()+count);
  return date.toISOString().slice(0,10);
};

function invalid(date, reason) {
  throw new Error(date ? `Invalid AI plan change for ${date}: ${reason}.` : `Invalid AI plan: ${reason}.`);
}

function checkChange(date, change, original, profiles, today) {
  if (!isRecord(change) || Object.keys(change).some(key => !fields.has(key))) invalid(date,"unexpected fields");
  const {decidedOn, reason, km, kind, text, profile, splits} = change;
  if (!isDay(decidedOn) || decidedOn >= date || decidedOn > today) invalid(date,"decidedOn must be an earlier day, not in the future");
  if (!Object.hasOwn(coachReasons,reason)) invalid(date,"unknown reason");
  if (!kinds.has(kind)) invalid(date,"unknown workout kind");
  if (!isTenths(km) || km < 0 || km > 45 || (kind === "rest") !== (km === 0) || (kind !== "rest" && km < 3)) invalid(date,"distance out of range");
  if (typeof text !== "string" || !text.trim() || text.length > 400 || /[\u0000-\u001f<>]/.test(text)) invalid(date,"text must be 1–400 plain characters");
  if (profile !== undefined && (kind === "rest" || profile === "race" || !Object.hasOwn(profiles,profile))) invalid(date,"unknown pace profile");
  if (kind === "quality" && profile === undefined) invalid(date,"a quality workout needs a pace profile");
  if (splits !== undefined) {
    if (kind === "rest" || !Array.isArray(splits) || splits.length < 2 || splits.length > 8 ||
        !splits.every(step => Array.isArray(step) && step.length === 2 && isTenths(step[0]) && step[0] > 0 && Object.hasOwn(coachEfforts,step[1])) ||
        Math.abs(splits.reduce((sum,[part]) => sum+part,0)-km) > .05) invalid(date,"splits must add up to the distance");
    if (splits.some(([,effort]) => Object.hasOwn(effortProfiles,effort) && !effortProfiles[effort].has(profile))) invalid(date,"split effort needs a matching pace profile");
  }
  if (original[1] === "race") invalid(date,"race day is fixed");
}

// Throws unless the whole file is valid, so a partly broken publication is never applied.
export function validateCoachPlan(data, weeks, profiles, today) {
  if (!isRecord(data) || Object.keys(data).some(key => key !== "updatedAt" && key !== "changes") || !isRecord(data.changes)) invalid("","unexpected structure");
  const entries = Object.entries(data.changes);
  if (entries.length > 84) invalid("","too many changes");
  if (data.updatedAt === null ? entries.length > 0 : typeof data.updatedAt !== "string" || Number.isNaN(Date.parse(data.updatedAt))) invalid("","updatedAt is required with changes");
  const planned = new Map(weeks.flatMap(week => week.days.map((day,d) => [dayAfter(week.start,d),day])));
  for (const [date,change] of entries) {
    if (!isDay(date) || !planned.has(date)) invalid(date,"not a plan day");
    checkChange(date, change, planned.get(date), profiles, today);
  }
  for (const week of weeks) {
    const total = week.days.reduce((sum,[km],d) => sum+(data.changes[dayAfter(week.start,d)]?.km ?? km),0);
    if (total > weeklyCeiling) invalid(week.start,`weekly volume above ${weeklyCeiling} km`);
  }
  return {updatedAt:data.updatedAt, changes:data.changes};
}

const canonical = change => change === undefined ? "" : JSON.stringify(
  [change.decidedOn, change.reason, change.km, change.kind, change.text, change.profile ?? null, change.splits ?? null]);

// Past and same-day prescriptions are history: only future dates may change, and only with today's decision date.
export function coachDiff(previous, current, today) {
  const dates = [...new Set([...Object.keys(previous.changes), ...Object.keys(current.changes)])].sort();
  const diff = [];
  for (const date of dates) {
    const before = previous.changes[date], after = current.changes[date];
    if (canonical(before) === canonical(after)) continue;
    if (date <= today) throw new Error(`${date} is not after ${today}; published prescriptions for past days and today cannot change.`);
    if (after && after.decidedOn !== today) throw new Error(`${date}: a new or changed entry must have decidedOn ${today}.`);
    diff.push({date, before:before ?? null, after:after ?? null});
  }
  return diff;
}
