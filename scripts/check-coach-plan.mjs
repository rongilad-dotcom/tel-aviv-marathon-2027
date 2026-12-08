// Run before publishing an AI review: validates assets/coach-plan.json and lists what changed since HEAD.
import {execFileSync} from "node:child_process";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {coachDiff, validateCoachPlan} from "../assets/coach-plan.js";
import {israelDay} from "../assets/plan-update.js";
import {paceProfiles, weeks} from "../assets/training-plan.js";

const root = fileURLToPath(new URL("..",import.meta.url));
const today = israelDay(new Date());
const read = text => validateCoachPlan(JSON.parse(text), weeks, paceProfiles, today);
const label = change => change ? `${change.km} km ${change.profile ?? change.kind}` : "baseline";

try {
  const current = read(await readFile(new URL("../assets/coach-plan.json",import.meta.url),"utf8"));
  let committed = "";
  try {
    committed = execFileSync("git",["show","HEAD:assets/coach-plan.json"],{cwd:root,encoding:"utf8",stdio:["ignore","pipe","ignore"]});
  } catch {}
  const previous = committed ? read(committed) : {changes:{}};
  const diff = coachDiff(previous, current, today);
  if (diff.length && !current.updatedAt) throw new Error("Set updatedAt when publishing changes.");
  console.log(diff.length ? diff.map(({date,before,after}) => `${date}: ${label(before)} -> ${label(after)}`).join("\n") : "No AI plan changes since HEAD.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
