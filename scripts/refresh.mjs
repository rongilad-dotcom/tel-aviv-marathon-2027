import {readFile, writeFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import {weeks} from "../assets/training-plan.js";
import {israelDay, shiftDay} from "../assets/plan-update.js";

export function prescribe(today, runs, previous = {}) {
  const days = {};
  // Today's prescription was made before today's run and should not disappear at 20:00.
  if (Object.hasOwn(previous,today)) days[today] = previous[today];
  const seven = shiftDay(today,-7), fortnight = shiftDay(today,-14);
  const horizon = shiftDay(today,7);
  const sessions = weeks.flatMap((week,i) => week.days.map(([km],d) => ({
    day:shiftDay(week.start,d), km, long:d === 5 && km >= 23, fixed:i === weeks.length-1
  })));
  const baseline = sessions.filter(s => s.day >= seven && s.day < today);
  if (baseline.length !== 7) return {asOf:today,days};
  const recent = runs.filter(run => run.date >= fortnight && run.date < today);
  const actual = recent.filter(run => run.date >= seven).reduce((sum,r) => sum+r.km,0);
  const planned = baseline.reduce((sum,s) => sum+s.km,0);
  const ratio = planned > 0 ? actual/planned : 1;
  const longest = recent.reduce((max,r) => Math.max(max,r.km),0);
  for (const {day,km,long,fixed} of sessions) {
    if (day <= today || day > horizon || fixed || !km) continue;
    let revised = ratio > 1.15 ? Math.floor(km*.85) : ratio < .8 ? Math.floor(km*.9) : km;
    if (long && longest+4 < km) revised = Math.min(revised,Math.floor(longest+3));
    if (revised < km) days[day] = revised < 4 ? 0 : revised;
  }
  return {asOf:today,days};
}

async function garmin(path, authorization, method = "GET") {
  const response = await fetch("https://personal.connectapi.garmin.com"+path, {
    method,headers:{Authorization:authorization},redirect:"error",signal:AbortSignal.timeout(25000)
  });
  if (!response.ok) throw new Error(`Garmin request failed (HTTP ${response.status}).`);
  return response;
}

async function fetchRuns(key,today) {
  const token = (await (await garmin("/personalapitoken-service/personal-api/personal-api-key/token",`ApiKey ${key}`,"POST")).text()).trim();
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) throw new Error("Invalid Garmin token response.");
  const runs = [];
  for (let start = 0; start < 1000; start += 100) {
    const query = new URLSearchParams({start:String(start),limit:"100",startDate:shiftDay(today,-14),endDate:shiftDay(today,-1)});
    const response = await garmin(`/activitylist-service/activities/search/activities?${query}`,`Bearer ${token}`);
    let page;
    try {page = await response.json();} catch {throw new Error("Invalid Garmin activity response.");}
    if (!Array.isArray(page) || page.length > 100) throw new Error("Incomplete activity response.");
    for (const a of page) {
      if (!a?.activityType?.typeKey) throw new Error("Invalid Garmin activity type.");
      if (!/(^|_)(running|run)($|_)/i.test(a.activityType.typeKey)) continue;
      if (!Number.isFinite(a.distance) || typeof a.startTimeLocal !== "string" ||
          !/^\d{4}-\d{2}-\d{2}/.test(a.startTimeLocal)) throw new Error("Invalid Garmin running activity.");
      if (a.distance > 0) runs.push({date:a.startTimeLocal.slice(0,10),km:Math.round(a.distance)/1000});
    }
    if (page.length < 100) return runs;
  }
  throw new Error("Activity pagination limit reached.");
}

async function main() {
  const today = israelDay(new Date());
  if (today > shiftDay(weeks.at(-1).start,weeks.at(-1).days.length-1)) return;
  const key = process.env.GARMIN_API_KEY;
  if (!key) throw new Error("Add the repository Actions secret GARMIN_API_KEY to enable cloud refresh.");
  const runs = await fetchRuns(key,today);
  const output = new URL("../assets/plan-update.json",import.meta.url);
  const previous = JSON.parse(await readFile(output,"utf8"));
  const update = prescribe(today,runs,previous.days);
  await writeFile(output, JSON.stringify(update)+"\n");
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(error => {console.error(error.message); process.exitCode = 1;});
}
