import {heights, paceProfiles, weeks} from "./training-plan.js?v=volume-1";
import {shiftDay, israelDay, isPilatesDay, revisedRun} from "./plan-update.js?v=volume-1";
import {coachEfforts, coachReasons, validateCoachPlan} from "./coach-plan.js?v=volume-1";

const names = ["ראשון","שני","שלישי","רביעי","חמישי","שישי","שבת"];
const times = ["06:30","06:45","06:30","06:30","06:45","07:15","07:30"];
const total = week => week.days.reduce((sum,[km]) => sum + km, 0);
const volume = km => new Intl.NumberFormat("he-IL",{maximumFractionDigits:1}).format(km);
const distance = km => km === 42.195 ? "42.195" : new Intl.NumberFormat("he-IL",{maximumFractionDigits:2}).format(km);
const dayLabel = new Intl.DateTimeFormat("he-IL", {day:"numeric",month:"long",timeZone:"UTC"});
const weekdayLabel = new Intl.DateTimeFormat("he-IL", {weekday:"long",day:"numeric",month:"long",timeZone:"UTC"});
const updateDate = new Intl.DateTimeFormat("he-IL", {day:"numeric",month:"long",year:"numeric",timeZone:"UTC"});
const updateTime = new Intl.DateTimeFormat("he-IL", {day:"numeric",month:"long",year:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:"Asia/Jerusalem"});
const clockTime = new Intl.DateTimeFormat("he-IL", {hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:"Asia/Jerusalem"});
const workoutLabels = {
  easy:"ריצה קלה", recovery:"ריצת התאוששות", long:"ריצה ארוכה", rest:"יום מנוחה", race:"יום המרוץ",
  strides:"ריצה קלה והאצות", recoveryStrides:"התאוששות והאצות לבחירה",
  hills:"אימון עליות", optionalHills:"ריצה קלה ועליות לבחירה",
  threshold:"אימון סף", finishSteady:"ארוכה עם סיום יציב לבחירה",
  marathon:"מקטעי מאמץ מרתון", longMarathon:"ארוכה עם מקטעי מרתון",
  test:"מבחן 10 ק״מ", rehearsal:"חזרת מרתון",
  longChosen:"ארוכה בקצב המרתון שנבחר", chosen:"מקטעים בקצב המרתון שנבחר"
};
// Isolate numeric expressions so Hebrew layout does not reverse repeats, paces or ranges.
const formatText = text => text
  .replace(/[&<>]/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;"})[char])
  .replace(/\d+(?:[.:]\d+)*(?:[×–/]\d+(?:[.:]\d+)*)*%?/g, number => `<bdi dir="ltr">${number}</bdi>`);
const dateAt = (start, delta) => {
  const date = new Date(`${start}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date;
};
const shortDate = date => `${date.getUTCDate()}.${date.getUTCMonth()+1}`;
const span = week => `${shortDate(dateAt(week.start,0))}–${shortDate(dateAt(week.start,week.days.length-1))}`;
const todayKey = israelDay(new Date());
const activeWeek = weeks.findIndex(week => week.start <= todayKey && dateAt(week.start,week.days.length-1).toISOString().slice(0,10) >= todayKey);
const jumpWeek = activeWeek >= 0 ? activeWeek : todayKey < weeks[0].start ? 0 : weeks.length-1;
const root = document.getElementById("weeks");
const ltr = value => `<bdi dir="ltr">${value}</bdi>`;
const pad = value => String(value).padStart(2,"0");
const clock = seconds => {
  const s = Math.round(seconds), h = Math.floor(s/3600), m = Math.floor(s%3600/60);
  return h ? `${h}:${pad(m)}:${pad(s%60)}` : `${m}:${pad(s%60)}`;
};
const signed = km => {
  const tenths = Math.round(Math.round(Math.abs(km)*100)/10);
  return tenths ? `${km > 0 ? "+" : "−"}${volume(tenths/10)}` : "0";
};
// A day or week is on plan within 10% of the planned distance, with a small absolute allowance.
const compare = (planned, done, allowance) => {
  if (!planned) return done ? "extra" : "rest";
  if (!done) return "missed";
  const diff = done - planned;
  return Math.abs(diff) <= Math.max(allowance, planned*.1) ? "done" : diff > 0 ? "over" : "under";
};
const actualTotals = (done,planned) => `<p class="actual-total">מצטבר השבוע · ${ltr(volume(done))} ק״מ מול ${ltr(volume(planned))} במקור עד יום זה</p>`;
// Same markup as the baseline split tables; distances and efforts are validated values from a fixed list.
function coachSplits(splits) {
  let start = 0;
  const items = splits.map(([km,effort]) => {
    const end = Math.round((start+km)*10)/10;
    const item = `<li><span class="split-range">${ltr(`${volume(start)}–${volume(end)}`)} <small>ק״מ</small></span><span>${ltr(volume(km))} ק״מ ${coachEfforts[effort]}</span></li>`;
    start = end;
    return item;
  }).join("");
  return `<div class="split-plan"><strong>חלוקת המרחק · מתחילת הריצה</strong><ul role="list">${items}</ul></div>`;
}
const coachRun = ({km,kind,text,profile,splits}) => [km,kind,text,profile,splits && coachSplits(splits)];
function coachNote(change, [km,kind,,profile]) {
  const original = kind === "rest" ? workoutLabels.rest : `${ltr(distance(km))} ק״מ, ${workoutLabels[profile || kind]}`;
  return `<p class="adjusted coach-change">עודכן בסקירת AI · ${ltr(shortDate(dateAt(change.decidedOn,0)))} · ${coachReasons[change.reason]} · במקור ${original}</p>`;
}
function pilatesStatus(key, update) {
  if (key > todayKey) return "מתוכנן";
  if (!update?.pilates || key > update.asOf) return "ממתין לסנכרון";
  if (update.pilates.has(key)) return "בוצע";
  return key === update.asOf ? "טרם נרשם בגרמין בעדכון האחרון" : "לא נרשם בגרמין";
}
function actualDay(key, planned, update, sums) {
  if (!update || key > todayKey) return "";
  if (key > update.asOf) {
    const text = key === todayKey ? "הביצוע של היום יופיע אחרי העדכון הבא, ב־10:15 או ב־20:00" : "ממתין לעדכון Garmin";
    return `<div class="day-actual" data-status="pending"><p class="actual-label">בפועל</p><p class="actual-status">${formatText(text)}</p></div>`;
  }
  const run = update.actual[key];
  const status = compare(planned, run?.km ?? 0, .5);
  const diff = `${ltr(signed((run?.km ?? 0)-planned))} ק״מ`;
  const labels = {
    done:"בוצע כמתוכנן", extra:"ריצה ביום מנוחה", rest:"מנוחה, כמתוכנן",
    over:`מעל התוכנית · ${diff}`, under:`פחות מהתוכנית · ${diff}`,
    missed:key === todayKey && update.updatedAt ? `לא נרשמה ריצה עד ${ltr(clockTime.format(new Date(update.updatedAt)))}` : "לא נרשמה ריצה"
  };
  const details = run ? [
    run.sec ? `זמן ${ltr(clock(run.sec))}` : "",
    run.sec ? `קצב ${ltr(clock(run.sec/run.km))} <small>דק׳/ק״מ</small>` : "",
    run.runs > 1 ? `${ltr(run.runs)} ריצות` : ""
  ].filter(Boolean).join(" · ") : "";
  return `<div class="day-actual" data-status="${status}">
    <p class="actual-label">בפועל</p>
    ${run ? `<p class="actual-km">${ltr(distance(run.km))} <small>ק״מ</small></p>` : ""}
    ${details ? `<p class="actual-stats">${details}</p>` : ""}
    <p class="actual-status">${labels[status]}</p>
    ${actualTotals(...sums)}
  </div>`;
}
function weekProgress(keys, days, update, weekly, [done,planned], plan, i) {
  if (!update || keys[0] > update.asOf) return "";
  const last = keys.at(-1);
  const through = update.asOf < last ? update.asOf : last;
  const covered = keys.filter(key => key <= through);
  const runs = covered.map(key => update.actual[key]).filter(Boolean);
  const remaining = days.slice(covered.length).reduce((sum,[km]) => sum+km,0);
  const count = runs.reduce((sum,run) => sum+run.runs,0);
  const timed = runs.length && runs.every(run => run.sec);
  const seconds = runs.reduce((sum,run) => sum+(run.sec ?? 0),0);
  const status = compare(planned,done,1);
  const share = weekly ? done/weekly*100 : 0;
  const target = weekly ? Math.min(100,planned/weekly*100) : 0;
  const complete = through === last;
  const labels = {done:"בטווח התכנון המקורי",over:"מעל התכנון המקורי",under:"מתחת לתכנון המקורי",missed:"טרם נרשמו ריצות",extra:"ריצות מעבר לתוכנית",rest:"ללא ריצות מתוכננות"};
  const pending = !complete && update.asOf < todayKey && keys.includes(todayKey);
  const showProjection = !complete && through === todayKey && (update.actual[through] || !days[covered.length-1][0]);
  const pilatesDue = covered.filter((_,d) => isPilatesDay(d));
  return `<section class="week-progress" data-status="${status}" aria-labelledby="progress-${i}">
    <div class="progress-head">
      <h3 id="progress-${i}">סיכום מצטבר</h3>
      <p>${complete ? "השבוע הסתיים · סיכום סופי" : formatText(`עד ${weekdayLabel.format(dateAt(through,0))}`)}</p>
    </div>
    <div class="progress-bar" role="img" aria-label="${Math.round(share)}% מהנפח השבועי המקורי"><span class="progress-fill" style="width:${Math.min(100,share).toFixed(1)}%"></span>${complete ? "" : `<span class="progress-target" style="inset-inline-start:${target.toFixed(1)}%" title="תכנון מקורי עד כה"></span>`}</div>
    <dl class="progress-stats">
      <div><dt>${complete ? "בוצע" : "בוצע עד כה"}</dt><dd><strong>${ltr(volume(done))}</strong> <small>ק״מ</small></dd><dd class="progress-sub">${complete ? "במקור" : "במקור עד כה"} ${ltr(volume(planned))} ק״מ</dd></div>
      <div><dt>הפרש מהמקור${complete ? "" : " עד כה"}</dt><dd><strong>${ltr(signed(done-planned))}</strong> <small>ק״מ</small></dd><dd class="progress-sub progress-verdict">${labels[status]}</dd></div>
      <div><dt>מהנפח השבועי המקורי</dt><dd><strong>${ltr(`${Math.round(share)}%`)}</strong></dd><dd class="progress-sub">מתוך ${ltr(volume(weekly))} ק״מ</dd></div>
      <div><dt>ריצות</dt><dd><strong>${ltr(count)}</strong></dd>${timed ? `<dd class="progress-sub">זמן ${ltr(clock(seconds))} · קצב ממוצע ${ltr(clock(seconds/done))}</dd>` : ""}</div>
    </dl>
    ${showProjection ? `<p class="progress-note"><strong>צפי לסוף השבוע: ${ltr(volume(done+remaining))} ק״מ</strong> · ${ltr(volume(done))} שבוצעו ועוד ${ltr(volume(remaining))} שנותרו לפי התוכנית המותאמת.</p>` : ""}
    ${update.pilates && pilatesDue.length ? `<p class="progress-note">פילאטיס: נרשמו ${ltr(pilatesDue.filter(key => update.pilates.has(key)).length)} מתוך ${ltr(pilatesDue.length)} שיעורים שתוכננו עד מועד העדכון.</p>` : ""}
    ${pending || i ? `<p class="progress-note">${[pending ? "הריצה של היום תיכלל אחרי העדכון הבא, ב־10:15 או ב־20:00." : "", i ? `מתחילת התוכנית: ${ltr(volume(plan[0]))} ק״מ מול ${ltr(volume(plan[1]))} ק״מ במקור עד כה.` : ""].filter(Boolean).join(" ")}</p>` : ""}
  </section>`;
}
// AI review changes take precedence over the automatic Garmin reductions for the same date.
function render(reductions, update = null, coach = {}) {
  const plan = [0,0];
  root.innerHTML = weeks.map((week,i) => {
    const days = week.days.map((original,day) => {
      const key = shiftDay(week.start,day);
      return Object.hasOwn(coach,key) ? coachRun(coach[key]) : revisedRun(original, day, reductions[key]);
    });
    const keys = days.map((_,day) => shiftDay(week.start,day));
    const sums = [0,0];
    const cumulative = keys.map((key,day) => {
      if (!update || key > update.asOf) return null;
      sums[0] += update.actual[key]?.km ?? 0;
      sums[1] += week.days[day][0];
      return [...sums];
    });
    plan[0] += sums[0];
    plan[1] += sums[1];
    const original = total(week);
    const adjusted = total({days});
    const progress = weekProgress(keys, days, update, original, sums, plan, i);
    const dates = `${dayLabel.format(dateAt(week.start,0))} עד ${dayLabel.format(dateAt(week.start,week.days.length-1))}`;
    const thursdayLong = days[4][1] === "long";
    const keyDay = thursdayLong ? 4 : 5;
    const [keyKm,keyKind] = days[keyDay];
    const summary = `${names[keyDay]} · ${keyKind === "race" ? "יום המרוץ" : `${volume(keyKm)} ק״מ`}`;
    const title = thursdayLong && week.days[5][1] === "quality" ? "ארוכה קלה ותרגול תדלוק" : week.title;
    const focus = thursdayLong
      ? "הארוכה בחמישי בבוקר בקצב שיחה. בשישי ריצת התאוששות ובשבת ריצה קלה."
      : week.focus;
    return `
    <details class="week" id="week-${i}" ${i === jumpWeek ? "open" : "hidden"}>
      <summary>
        <span class="counter">שבוע <bdi dir="ltr">${String(i+1).padStart(2,"0")}</bdi></span>
        <span class="week-title">
          <strong>${formatText(title)}</strong>
          <span class="week-dates">${formatText(dates)}</span>
          <span class="week-caption"><span class="friday-summary">${formatText(summary)}</span> ${i === activeWeek ? '<span class="current-pill">השבוע הנוכחי</span>' : ""}</span>
        </span>
        <span class="week-total">
          <span><span class="vol-label">מקורי</span><span class="vol">${ltr(volume(original))} <small>ק״מ</small></span></span>
          <span><span class="vol-label">מותאם</span><span class="vol">${ltr(volume(adjusted))} <small>ק״מ</small></span></span>
          <span><span class="vol-label">בפועל</span><span class="vol vol-done">${progress ? `${ltr(volume(sums[0]))} <small>ק״מ</small>` : "—"}</span></span>
        </span>
        <span class="chevron" aria-hidden="true">⌄</span>
      </summary>
      <div class="week-body">
        <p class="week-focus"><strong>הדגש השבועי</strong> ${formatText(focus)}</p>
        ${progress}
        <div class="days">${days.map(([km,kind,text,profile,splits],day) => {
          const time = kind === "rest" ? "ללא ריצה" : kind === "race" ? "07:15 · זינוק" : `${times[day]} · בוקר`;
          const paces = kind === "rest" ? [] : paceProfiles[profile || kind];
          const date = dateAt(week.start,day);
          const key = keys[day];
          const isToday = key === todayKey;
          const change = Object.hasOwn(coach,key) ? coach[key] : null;
          const changed = !change && week.days[day][0] !== km;
          const pilates = isPilatesDay(day);
          const targets = paces.length || pilates;
          return `<article class="day ${kind}${day === keyDay ? " friday" : ""}" data-day="${key}" aria-labelledby="day-${key}"${isToday ? ' aria-current="date"' : ""}>
            <div class="day-meta">
              <div class="day-when"><h3 id="day-${key}">${names[day]}</h3><time class="day-date" datetime="${key}"><bdi dir="ltr">${shortDate(date)}</bdi></time></div>
              <p class="run-km"><bdi dir="ltr">${distance(km)}</bdi> <small>ק״מ</small></p>
              <p class="run-time">${formatText(time)}</p>
            </div>
            <div class="day-main${targets ? "" : " wide"}">
              <div class="day-tags"><span class="session-kind">${formatText(workoutLabels[profile || kind])}</span> ${isToday ? '<span class="today-label">היום</span>' : ""}</div>
              <p class="session">${formatText(text)}</p>${splits ?? ""}
              ${changed ? `<p class="adjusted">הותאם לפי Garmin · במקור <bdi dir="ltr">${distance(week.days[day][0])}</bdi> ק״מ</p>` : ""}${change ? coachNote(change, week.days[day]) : ""}
            </div>
            ${targets ? `<div class="day-targets">
              ${paces.length ? `<p class="paces-heading">קצבים משוערים · דק׳/ק״מ</p><dl class="day-paces">${paces.map(([label,pace]) => `<div><dt>${formatText(label)}</dt><dd>${formatText(pace)}</dd></div>`).join("")}</dl>` : ""}
              ${pilates ? `<p class="pilates"><strong>פילאטיס</strong> · <bdi dir="ltr">09:00</bdi>${i === weeks.length-1 ? " · עומס קל" : ""} · <strong>${pilatesStatus(key,update)}</strong></p>` : ""}
            </div>` : ""}
            ${actualDay(key, km, update, cumulative[day])}
          </article>`;
        }).join("")}</div>
      </div>
    </details>`;
  }).join("");
}
render({});
document.getElementById("peak").innerHTML = `<bdi dir="ltr">${Math.max(...weeks.map(total))}</bdi> <small>ק״מ</small>`;
const panels = root.children;
const picker = document.getElementById("week-select");
const previous = document.getElementById("previous-week");
const next = document.getElementById("next-week");
weeks.forEach((week,i) => picker.add(new Option(`שבוע ${i+1} · \u2066${span(week)}\u2069`, String(i))));
function showWeek(i) {
  picker.value = String(i);
  previous.disabled = i === 0;
  next.disabled = i === weeks.length-1;
  Array.from(panels).forEach((panel,j) => {panel.hidden = i !== j; panel.open = i === j;});
}
showWeek(jumpWeek);
picker.onchange = () => showWeek(Number(picker.value));
previous.onclick = () => showWeek(Number(picker.value)-1);
next.onclick = () => showWeek(Number(picker.value)+1);
const setOpen = state => Array.from(panels).forEach(panel => {panel.hidden = false; panel.open = state;});
document.getElementById("all-weeks").addEventListener("click", () => setOpen(true));
document.getElementById("close-weeks").addEventListener("click", () => setOpen(false));
const currentButton = document.getElementById("current-week");
if (activeWeek < 0) currentButton.textContent = jumpWeek === 0 ? "לתחילת התוכנית" : "לשבוע המרוץ";
currentButton.addEventListener("click", () => {
  const panel = panels[jumpWeek];
  showWeek(jumpWeek);
  panel.querySelector("summary").focus({preventScroll:true});
  panel.scrollIntoView({block:"start"});
});
let printState;
window.addEventListener("beforeprint", () => {
  printState = Array.from(panels,panel => [panel.open,panel.hidden]);
  setOpen(true);
});
window.addEventListener("afterprint", () => {
  if (printState) Array.from(panels).forEach((panel,i) => [panel.open,panel.hidden] = printState[i]);
  printState = undefined;
});
document.getElementById("print-plan").addEventListener("click", () => window.print());
const theme = document.getElementById("theme");
const appearance = matchMedia("(prefers-color-scheme: dark)");
const rootElement = document.documentElement;
const isDark = () => rootElement.dataset.theme ? rootElement.dataset.theme === "dark" : appearance.matches;
const updateThemeLabel = () => {
  theme.textContent = isDark() ? "מצב בהיר" : "מצב כהה";
  theme.setAttribute("aria-label",isDark() ? "מעבר לתצוגה בהירה" : "מעבר לתצוגה כהה");
};
theme.addEventListener("click", () => {
  rootElement.dataset.theme = isDark() ? "light" : "dark";
  updateThemeLabel();
});
if (appearance.addEventListener) appearance.addEventListener("change", updateThemeLabel);
else appearance.addListener(updateThemeLabel);
updateThemeLabel();
const raw = file => fetch(`https://raw.githubusercontent.com/rongilad-dotcom/tel-aviv-marathon-2027/main/assets/${file}`,{cache:"no-store",credentials:"omit"})
  .then(response => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  });
function readUpdate({asOf, days, updatedAt, actual, pilates}) {
  if (asOf === null) return null;
  const isDay = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const isRecord = value => value && typeof value === "object" && !Array.isArray(value);
  const isTotal = value => isRecord(value) && Number.isFinite(value.km) && value.km > 0 && value.km < 300 &&
    Number.isInteger(value.runs) && value.runs > 0 && (value.sec === undefined || (Number.isInteger(value.sec) && value.sec > 0));
  if (!isDay(asOf) || asOf > todayKey || !isRecord(days) ||
      !Object.entries(days).every(([date,km]) => isDay(date) && date >= weeks[0].start && date <= shiftDay(asOf,7) && Number.isInteger(km) && km >= 0) ||
      (updatedAt !== undefined && (typeof updatedAt !== "string" || Number.isNaN(Date.parse(updatedAt)) || israelDay(new Date(updatedAt)) !== asOf)) ||
      (actual !== undefined && (!isRecord(actual) || !Object.entries(actual).every(([date,total]) => isDay(date) && date >= weeks[0].start && date <= asOf && isTotal(total)))) ||
      (pilates !== undefined && (!Array.isArray(pilates) || !pilates.every(date => isDay(date) && date >= weeks[0].start && date <= asOf && isPilatesDay(dateAt(date,0).getUTCDay()))))) {
    throw new Error("Invalid plan update");
  }
  return {asOf, days, updatedAt, actual, pilates};
}
function showCoach(result) {
  const status = document.getElementById("coach-status");
  if (result.status === "rejected") {
    console.error("AI plan changes unavailable", result.reason);
    status.dataset.state = "warning";
    status.textContent = "לא ניתן לטעון את שינויי סקירת ה־AI. מוצגת התוכנית ללא שינויים אלה.";
    return;
  }
  const {updatedAt, changes} = result.value;
  const upcoming = Object.keys(changes).filter(date => date >= todayKey).sort();
  status.dataset.state = "ready";
  if (!upcoming.length) {
    status.textContent = "סקירת AI · אין שינויים פתוחים באימונים הקרובים";
    return;
  }
  const dates = upcoming.slice(0,4).map(date => ltr(shortDate(dateAt(date,0)))).join(", ") + (upcoming.length > 4 ? " ועוד" : "");
  status.innerHTML = `סקירת AI · עודכנו אימונים: ${dates} · <time datetime="${updatedAt}">${formatText(updateTime.format(new Date(updatedAt)))}</time>`;
}
async function loadUpdate() {
  const status = document.getElementById("adapt-status");
  status.textContent = "מוצגת תוכנית הבסיס · בודק עדכון Garmin…";
  status.dataset.state = "loading";
  // GitHub does not rebuild branch-based Pages for commits made by GITHUB_TOKEN.
  const [updated, coached] = await Promise.allSettled([
    raw("plan-update.json").then(readUpdate),
    raw("coach-plan.json").then(data => validateCoachPlan(data,weeks,paceProfiles,todayKey))
  ]);
  const plan = updated.status === "fulfilled" ? updated.value : null;
  const state = Array.from(panels,p => [p.open,p.hidden]);
  render(plan?.days ?? {}, plan?.actual ? {...plan, pilates:plan.pilates === undefined ? null : new Set(plan.pilates)} : null,
    coached.status === "fulfilled" ? coached.value.changes : {});
  Array.from(panels).forEach((p,i) => [p.open,p.hidden] = state[i]);
  showCoach(coached);
  if (updated.status === "rejected") {
    console.error("Public plan update unavailable", updated.reason);
    status.dataset.state = "warning";
    status.textContent = "לא ניתן לטעון את עדכון Garmin. מוצגת תוכנית הבסיס, ללא ההתאמות האחרונות.";
    return;
  }
  if (!plan) {
    status.dataset.state = "warning";
    status.textContent = "Garmin · ממתין לעדכון ראשון. מוצגת תוכנית הבסיס.";
    return;
  }
  const {asOf, days, updatedAt} = plan;
  const stale = asOf < shiftDay(todayKey,-1);
  const label = stale ? "העדכון האחרון אינו עדכני" : Object.keys(days).some(date => date >= todayKey) ? "פורסמו התאמות לתוכנית" : "התוכנית נשארה ללא שינוי";
  const when = updatedAt ? updateTime.format(new Date(updatedAt)) : updateDate.format(dateAt(asOf,0));
  status.dataset.state = stale ? "warning" : "ready";
  status.innerHTML = `Garmin · ${label} · <time datetime="${updatedAt ?? asOf}">${formatText(when)}</time>`;
}
loadUpdate();
const svgNS = "http://www.w3.org/2000/svg";
const draw = (parent,tag,attributes,text) => {
  const node = document.createElementNS(svgNS,tag);
  Object.entries(attributes).forEach(([key,value]) => node.setAttribute(key,value));
  if (text !== undefined) node.textContent = text;
  parent.append(node);
};
const elev = document.getElementById("elevation");
const ex = km => 43 + km/42.195*645;
const ey = meters => 148 - meters/40*122;
[[26,28],[31,34]].forEach(([from,to]) => draw(elev,"rect",{x:ex(from),y:ey(40),width:ex(to)-ex(from),height:122,class:"chart-hill"}));
[0,10,20,30,40].forEach((m,i) => {
  draw(elev,"line",{x1:ex(0),x2:ex(42.195),y1:ey(m),y2:ey(m),class:"chart-grid"});
  draw(elev,"text",{x:33,y:ey(m)+4,"text-anchor":"end",class:`chart-label${i % 2 ? " chart-minor-tick" : ""}`},`${m}`);
});
[0,10,20,30,42.195].forEach(k => draw(elev,"text",{x:ex(k),y:171,"text-anchor":"middle",class:"chart-label"},k === 42.195 ? "42.2" : `${k}`));
const points = heights.map((h,i) => `${ex(i === heights.length-1 ? 42.195 : i).toFixed(2)},${ey(h).toFixed(2)}`).join(" ");
draw(elev,"polygon",{points:`${ex(0)},${ey(0)} ${points} ${ex(42.195)},${ey(0)}`,class:"chart-area"});
draw(elev,"polyline",{points,class:"chart-mark"});
draw(elev,"text",{x:ex(33),y:ey(34.5)-8,"text-anchor":"middle",class:"chart-label"},"≈33 km");
const chart = document.getElementById("volume-chart");
const vy = km => 135 - km/140*107;
[0,35,70,105,140].forEach((km,i) => {
  draw(chart,"line",{x1:40,x2:701,y1:vy(km),y2:vy(km),class:"chart-grid"});
  draw(chart,"text",{x:34,y:vy(km)+4,"text-anchor":"end",class:`chart-label${i % 2 ? " chart-minor-tick" : ""}`},`${km}`);
});
weeks.forEach((week,i) => {
  const km = total(week);
  const x = 56+i*54;
  draw(chart,"rect",{x,y:vy(km),width:29,height:vy(0)-vy(km),rx:4,class:`chart-bar${i === 11 ? " race" : i >= 9 ? " taper" : ""}`});
  draw(chart,"text",{x:x+14.5,y:vy(km)-5,"text-anchor":"middle",class:"chart-label"},volume(km));
  draw(chart,"text",{x:x+14.5,y:154,"text-anchor":"middle",class:"chart-label"},`${i+1}`);
});
