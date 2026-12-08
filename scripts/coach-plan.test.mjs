import assert from "node:assert/strict";
import test from "node:test";
import {coachDiff, validateCoachPlan} from "../assets/coach-plan.js";
import {paceProfiles, weeks} from "../assets/training-plan.js";
import {prescribe} from "./refresh.mjs";

const easy = (km, decidedOn = "2026-12-20") => ({decidedOn, reason:"recovery", km, kind:"easy", text:`ריצה קלה ${km} ק״מ`});
const plan = changes => ({updatedAt:"2026-12-20T18:10:00Z", changes});
const check = (changes, today = "2026-12-20") => validateCoachPlan(plan(changes), weeks, paceProfiles, today);
// Seven days ending 19.12 with a 26 km Friday, so the long-run cap does not interfere with the volume rule.
const runs = total => Array.from({length:7}, (_,i) => ({date:`2026-12-${13+i}`, km:i === 5 ? 26 : (total-26)/6}));

test("a valid AI plan with marathon segments is accepted",() => {
  const friday = {decidedOn:"2026-12-20", reason:"load", km:26, kind:"quality", profile:"longMarathon",
    text:"ארוכה 26 ק״מ עם מקטע מרתון", splits:[[8,"easy"],[12,"marathon"],[6,"easy"]]};
  assert.deepEqual(Object.keys(check({"2026-12-22":easy(14), "2026-12-25":friday}).changes), ["2026-12-22","2026-12-25"]);
  assert.deepEqual(validateCoachPlan({updatedAt:null, changes:{}}, weeks, paceProfiles, "2026-12-20").changes, {});
});

test("invalid AI changes are rejected",() => {
  const cases = {
    "race day": {"2027-02-26":easy(10)},
    "same-day decision": {"2026-12-22":easy(14,"2026-12-22")},
    "decision after today": {"2026-12-23":easy(14,"2026-12-21")},
    "quality without profile": {"2026-12-22":{...easy(14), kind:"quality"}},
    "splits mismatch": {"2026-12-22":{...easy(14), splits:[[8,"easy"],[6,"easy"],[1,"easy"]]}},
    "marathon split without marathon paces": {"2026-12-25":{...easy(24), kind:"long", splits:[[12,"easy"],[12,"marathon"]]}},
    "private field": {"2026-12-22":{...easy(14), hrv:41}},
    "markup": {"2026-12-22":{...easy(14), text:"<img src=x>"}},
    "run of zero km": {"2026-12-22":{...easy(0)}},
    "week above 150 km": {"2026-12-21":easy(45), "2026-12-23":easy(45)}
  };
  for (const [name,changes] of Object.entries(cases)) assert.throws(() => check(changes), Error, name);
  assert.throws(() => validateCoachPlan({updatedAt:null, changes:{"2026-12-22":easy(14)}}, weeks, paceProfiles, "2026-12-20"));
});

test("published history is frozen and new decisions carry today's date",() => {
  const before = plan({"2026-12-22":easy(14)});
  assert.throws(() => coachDiff(before, plan({"2026-12-22":easy(12)}), "2026-12-22"), /cannot change/);
  assert.throws(() => coachDiff(before, plan({"2026-12-22":easy(14), "2026-12-24":easy(10,"2026-12-19")}), "2026-12-20"), /decidedOn/);
  assert.deepEqual(coachDiff(before, plan({"2026-12-24":easy(10)}), "2026-12-20").map(({date,after}) => [date, after?.km ?? null]),
    [["2026-12-22",null], ["2026-12-24",10]]);
  assert.deepEqual(coachDiff(before, plan({"2026-12-22":{...easy(14), text:easy(14).text}}), "2026-12-24"), []);
});

test("the cloud refresh measures against AI distances and does not reduce them again",() => {
  // Planned 99 km; the AI cut 15.12 from 17 to 10 km, so 75 km done is on target (above 80% of 92).
  assert.deepEqual(prescribe("2026-12-20", runs(75), {}, {}).days["2026-12-21"], 13);
  assert.deepEqual(prescribe("2026-12-20", runs(75), {}, {"2026-12-15":easy(10,"2026-12-14")}).days, {});
  // Low volume reduces the coming week, except dates the AI already set.
  const {days} = prescribe("2026-12-20", runs(50), {}, {"2026-12-22":easy(14)});
  assert.equal(days["2026-12-21"], 13);
  assert.equal(Object.hasOwn(days,"2026-12-22"), false);
});
