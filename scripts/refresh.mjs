import {readFile, writeFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import {paceProfiles, weeks} from "../assets/training-plan.js";
import {israelDay, isPilatesDay, shiftDay} from "../assets/plan-update.js";
import {validateCoachPlan} from "../assets/coach-plan.js";

const planStart = weeks[0].start;
const plannedPilates = new Set(weeks.flatMap(week => week.days.flatMap((_,d) => isPilatesDay(d) ? [shiftDay(week.start,d)] : [])));
const genericFitness = /^(?:other|fitness_equipment|(?:indoor_)?cardio(?:_training)?|strength_training|training|yoga|flexibility)$/i;
const pilatesName = /(?<![\p{L}\p{N}])(?:pilates|פילא?טיס)(?![\p{L}\p{N}])/iu;

// Public daily totals only: no activity names, IDs, start times, routes or heart rate.
export function summarize(runs, today) {
  const totals = {};
  for (const {date,km,sec} of runs) {
    if (date < planStart || date > today) continue;
    const day = totals[date] ??= {km:0,sec:0,runs:0};
    day.km += km;
    day.runs += 1;
    if (day.sec !== null) day.sec = Number.isFinite(sec) && sec > 0 ? day.sec+sec : null;
  }
  return Object.fromEntries(Object.keys(totals).sort().map(date => {
    const {km,sec,runs} = totals[date];
    return [date,{km:Math.round(km*100)/100,...(sec === null ? {} : {sec:Math.round(sec)}),runs}];
  }));
}

// Keep the original mileage reference even when a coach has changed individual workouts.
export function prescribe(today, runs, previous = {}, coach = {}) {
  const days = {};
  // Keep prescriptions already shown, so completed days are compared with the plan that applied then.
  for (const [day,km] of Object.entries(previous)) if (day >= planStart && day <= today) days[day] = km;
  const seven = shiftDay(today,-7), fortnight = shiftDay(today,-14);
  const horizon = shiftDay(today,7);
  const sessions = weeks.flatMap((week,i) => week.days.map(([km],d) => {
    const day = shiftDay(week.start,d);
    const coached = Object.hasOwn(coach,day);
    return {day, km, long:d === 5 && km >= 23, fixed:i === weeks.length-1 || coached};
  }));
  const baseline = sessions.filter(s => s.day >= seven && s.day < today);
  if (baseline.length !== 7) return {asOf:today,days};
  const recent = runs.filter(run => run.date >= fortnight && run.date < today);
  const actual = recent.filter(run => run.date >= seven).reduce((sum,r) => sum+r.km,0);
  const planned = baseline.reduce((sum,s) => sum+s.km,0);
  // Following prescribed cuts is not a missed-volume signal. Never use them to infer excess.
  const prescribed = baseline.reduce((sum,{day,km}) => sum + (coach[day]?.km ?? previous[day] ?? km),0);
  const ratio = planned > 0 ? actual/planned : 1;
  const low = ratio < .8 && actual < prescribed*.8;
  const longest = recent.reduce((max,r) => Math.max(max,r.km),0);
  for (const {day,km,long,fixed} of sessions) {
    if (day <= today || day > horizon || fixed || !km) continue;
    let revised = ratio > 1.15 ? Math.floor(km*.85) : low ? Math.floor(km*.9) : km;
    if (long && longest+4 < km) revised = Math.min(revised,Math.floor(longest+3));
    if (revised < km) days[day] = revised < 4 ? 0 : revised;
  }
  return {asOf:today,days};
}

const transientStatus = new Set([408,429,500,502,503,504]);
const pause = ms => new Promise(resolve => setTimeout(resolve,ms));
class TemporaryStatus extends Error {}
class BodyFailure extends Error {}
const transientCodes = new Set(["ECONNRESET","ECONNREFUSED","ETIMEDOUT","EPIPE","EAI_AGAIN","ENETUNREACH","EHOSTUNREACH",
  "UND_ERR_SOCKET","UND_ERR_CLOSED","UND_ERR_CONNECT_TIMEOUT","UND_ERR_HEADERS_TIMEOUT","UND_ERR_BODY_TIMEOUT"]);
// Timeouts, temporary HTTP statuses and dropped or refused connections; not redirects or certificate failures.
const temporary = error => error instanceof BodyFailure ? temporary(error.cause) :
  error instanceof TemporaryStatus || error?.name === "TimeoutError" ||
  (error instanceof TypeError && transientCodes.has(error.cause?.code));

// Garmin occasionally times out or is briefly unavailable; retry only those failures, within one shared deadline.
export async function withRetries(attempt, {deadline, delays = [15000,45000], wait = pause, now = Date.now}) {
  for (let i = 0; ; i++) {
    const remaining = deadline - now();
    if (remaining <= 0) throw new Error("Garmin refresh ran out of time.");
    try {
      return await attempt(Math.min(25000,remaining));
    } catch (error) {
      const delay = delays[i];
      if (!temporary(error) || delay === undefined || now()+delay+5000 > deadline) throw error;
      await wait(delay);
    }
  }
}

// The whole request, including reading the body, is one attempt.
export function garmin(path, authorization, {method = "GET", read, invalid, ...retry}) {
  return withRetries(async timeout => {
    const response = await fetch("https://personal.connectapi.garmin.com"+path, {
      method,headers:{Authorization:authorization},redirect:"error",signal:AbortSignal.timeout(timeout)
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      const Failure = transientStatus.has(response.status) ? TemporaryStatus : Error;
      throw new Failure(`Garmin request failed (HTTP ${response.status}).`);
    }
    try {
      return await read(response);
    } catch (error) {
      throw invalid && temporary(error) ? new BodyFailure(invalid,{cause:error}) : error;
    }
  },retry);
}

async function readActivities(response) {
  const text = await response.text();
  try {return JSON.parse(text);} catch {throw new Error("Invalid Garmin activity response.");}
}

export async function fetchActivities(key,from,through,deadline) {
  const token = (await garmin("/personalapitoken-service/personal-api/personal-api-key/token",`ApiKey ${key}`,
    {method:"POST",read:response => response.text(),deadline})).trim();
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) throw new Error("Invalid Garmin token response.");
  const runs = [];
  const pilates = new Set();
  for (let start = 0; start < 1000; start += 100) {
    const query = new URLSearchParams({start:String(start),limit:"100",startDate:from,endDate:through});
    const page = await garmin(`/activitylist-service/activities/search/activities?${query}`,`Bearer ${token}`,
      {read:readActivities,invalid:"Invalid Garmin activity response.",deadline});
    if (!Array.isArray(page) || page.length > 100) throw new Error("Incomplete activity response.");
    for (const a of page) {
      const type = a?.activityType?.typeKey;
      if (typeof type !== "string" || !type) throw new Error("Invalid Garmin activity type.");
      if (/(^|_)pilates($|_)/i.test(type) || (genericFitness.test(type) && typeof a.activityName === "string" && pilatesName.test(a.activityName))) {
        const date = typeof a.startTimeLocal === "string" && /^(\d{4}-\d{2}-\d{2})(?:[ T]|$)/.exec(a.startTimeLocal)?.[1];
        if (!date) throw new Error("Invalid Garmin Pilates date.");
        if (date >= from && date <= through && plannedPilates.has(date)) pilates.add(date);
        continue;
      }
      if (!/(^|_)(running|run)($|_)/i.test(type)) continue;
      if (!Number.isFinite(a.distance) || typeof a.startTimeLocal !== "string" ||
          !/^\d{4}-\d{2}-\d{2}/.test(a.startTimeLocal)) throw new Error("Invalid Garmin running activity.");
      if (a.distance > 0) runs.push({date:a.startTimeLocal.slice(0,10),km:Math.round(a.distance)/1000,sec:a.duration});
    }
    if (page.length < 100) return {runs,pilates:[...pilates].sort()};
  }
  throw new Error("Activity pagination limit reached.");
}

// A broken AI publication must not stop the daily totals; the site rejects the same file and shows a warning.
async function readCoach(today) {
  try {
    const data = JSON.parse(await readFile(new URL("../assets/coach-plan.json",import.meta.url),"utf8"));
    return validateCoachPlan(data,weeks,paceProfiles,today).changes;
  } catch (error) {
    if (error.code !== "ENOENT") console.warn(`::warning::AI plan changes ignored: ${error.message}`);
    return {};
  }
}

async function main() {
  const now = new Date();
  const today = israelDay(now);
  // Run once more after race day so a delayed evening refresh still records the race.
  if (today > shiftDay(weeks.at(-1).start,weeks.at(-1).days.length)) return;
  const key = process.env.GARMIN_API_KEY;
  if (!key) throw new Error("Add the repository Actions secret GARMIN_API_KEY to enable cloud refresh.");
  const fortnight = shiftDay(today,-14);
  // Six minutes for Garmin leaves room for checkout and publishing within the 10-minute job limit.
  const deadline = now.getTime()+6*60*1000;
  const {runs,pilates} = await fetchActivities(key,fortnight < planStart ? fortnight : planStart,today,deadline);
  const output = new URL("../assets/plan-update.json",import.meta.url);
  const previous = JSON.parse(await readFile(output,"utf8"));
  const update = {
    ...prescribe(today,runs,previous.days,await readCoach(today)),
    updatedAt:now.toISOString().replace(/\.\d+Z$/,"Z"),
    actual:summarize(runs,today),
    pilates
  };
  await writeFile(output, JSON.stringify(update)+"\n");
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(error => {console.error(error.message); process.exitCode = 1;});
}
