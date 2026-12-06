import {heights, paceProfiles, weeks} from "./training-plan.js";
import {shiftDay, israelDay, revisedRun} from "./plan-update.js";

const names = ["ראשון","שני","שלישי","רביעי","חמישי","שישי","שבת"];
const times = ["06:30","06:45","06:30","06:30","06:45","07:15","07:30"];
const total = week => week.days.reduce((sum,[km]) => sum + km, 0);
const volume = km => new Intl.NumberFormat("he-IL",{maximumFractionDigits:1}).format(km);
const distance = km => km === 42.195 ? "42.195" : new Intl.NumberFormat("he-IL",{maximumFractionDigits:2}).format(km);
const dateAt = (start, delta) => {
  const date = new Date(`${start}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date;
};
const shortDate = date => `${date.getUTCDate()}.${date.getUTCMonth()+1}`;
const dateKey = date => date.toISOString().slice(0,10);
const span = week => `${shortDate(dateAt(week.start,0))}–${shortDate(dateAt(week.start,week.days.length-1))}`;
const todayKey = israelDay(new Date());
const activeWeek = weeks.findIndex(week => week.start <= todayKey && dateAt(week.start,week.days.length-1).toISOString().slice(0,10) >= todayKey);
const jumpWeek = activeWeek >= 0 ? activeWeek : todayKey < weeks[0].start ? 0 : weeks.length-1;
const root = document.getElementById("weeks");
function render(reductions) {
root.innerHTML = weeks.map((week,i) => {
  const days = week.days.map((original,day) => revisedRun(original, day, reductions[shiftDay(week.start,day)]));
  return `
  <details class="week" id="week-${i}" ${i === jumpWeek ? "open" : "hidden"}>
    <summary><span class="counter">ש׳ ${i+1}</span><span class="week-title"><strong>${week.title}</strong><small><bdi>${span(week)}</bdi>${i === activeWeek ? " · השבוע הנוכחי" : ""}</small><small class="friday-summary">שישי · <bdi>${volume(days[5][0])}</bdi> ק״מ</small></span><span class="vol"><bdi>${volume(total({days}))}</bdi> ק״מ</span><span class="chevron" aria-hidden="true">⌄</span></summary>
    <div class="week-body">
      <p class="muted">${week.focus}</p>
      <div class="days">${days.map(([km,kind,text,profile,splits],day) => {
        const time = kind === "rest" ? "ללא ריצה" : kind === "race" ? "07:15 · זינוק" : `${times[day]} · בוקר`;
        const paces = kind === "rest" ? [] : paceProfiles[profile || kind];
        const date = dateAt(week.start,day);
        const isToday = dateKey(date) === todayKey;
        const changed = week.days[day][0] !== km;
        return `<article class="day ${kind}${day === 5 ? " friday" : ""}" data-day="${dateKey(date)}"${isToday ? ' aria-current="date"' : ""}><h3>${names[day]} <small><bdi>${shortDate(date)}</bdi>${isToday ? " · היום" : ""}</small></h3>
          <p class="run-km"><bdi>${distance(km)}</bdi> <small>ק״מ</small></p><p class="run-time">${time}</p><p class="session">${text}</p>${splits ?? ""}
          ${changed ? `<p class="adjusted">הותאם לפי Garmin · במקור ${distance(week.days[day][0])} ק״מ</p>` : ""}
          ${paces.length ? `<div class="day-paces">${paces.map(([label,pace]) => `<div>${label}: ${/\d:\d{2}/.test(pace) ? `<bdi>${pace}</bdi>` : pace}</div>`).join("")}</div>` : ""}
          ${day === 0 || day === 3 ? `<p class="pilates">פילאטיס <bdi>09:00</bdi>${i === weeks.length-1 ? " · קל" : ""}</p>` : ""}</article>`;
      }).join("")}</div>
    </div>
  </details>`;
}).join("");
}
render({});
document.getElementById("peak").textContent = `${Math.max(...weeks.map(total))} ק״מ`;
const panels = root.children;
const picker = document.getElementById("week-select");
const previous = document.getElementById("previous-week");
const next = document.getElementById("next-week");
weeks.forEach((week,i) => picker.add(new Option(`שבוע ${i+1} · ${span(week)}`, String(i))));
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
  theme.textContent = isDark() ? "☀ בהיר" : "☾ כהה";
  theme.setAttribute("aria-label",isDark() ? "מעבר לתצוגה בהירה" : "מעבר לתצוגה כהה");
};
theme.addEventListener("click", () => {
  rootElement.dataset.theme = isDark() ? "light" : "dark";
  updateThemeLabel();
});
if (appearance.addEventListener) appearance.addEventListener("change", updateThemeLabel);
else appearance.addListener(updateThemeLabel);
updateThemeLabel();
async function loadUpdate() {
  const status = document.getElementById("adapt-status");
  status.textContent = "מוצגת תוכנית הבסיס · בודק עדכון…";
  try {
    // GitHub does not rebuild branch-based Pages for commits made by GITHUB_TOKEN.
    const response = await fetch("https://raw.githubusercontent.com/rongilad-dotcom/tel-aviv-marathon-2027/main/assets/plan-update.json",{cache:"no-store",credentials:"omit"});
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const {asOf, days} = await response.json();
    if (asOf === null) {
      status.textContent = "תוכנית בסיס · עדכון Garmin ראשון עדיין לא פורסם.";
      return;
    }
    if (typeof asOf !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(asOf) || asOf > todayKey ||
        !days || typeof days !== "object" || Array.isArray(days) ||
        !Object.entries(days).every(([date,km]) => /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= asOf && date <= shiftDay(asOf,7) && Number.isInteger(km) && km >= 0)) {
      throw new Error("Invalid plan update");
    }
    const state = Array.from(panels,p => [p.open,p.hidden]);
    render(days);
    Array.from(panels).forEach((p,i) => [p.open,p.hidden] = state[i]);
    const label = asOf < shiftDay(todayKey,-1) ? "העדכון אינו עדכני" : Object.keys(days).length ? "פורסמו התאמות" : "אין שינוי בתוכנית";
    status.textContent = `Garmin · ${label} · ${asOf}`;
  } catch (error) {
    console.error("Public plan update unavailable", error);
    status.textContent = "מוצגת תוכנית הבסיס · לא ניתן לטעון את העדכון האחרון.";
  }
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
[0,10,20,30,40].forEach(m => {
  draw(elev,"line",{x1:ex(0),x2:ex(42.195),y1:ey(m),y2:ey(m),class:"chart-grid"});
  draw(elev,"text",{x:33,y:ey(m)+4,"text-anchor":"end",class:"chart-label"},`${m}`);
});
[0,10,20,30,42.195].forEach(k => draw(elev,"text",{x:ex(k),y:171,"text-anchor":"middle",class:"chart-label"},k === 42.195 ? "42.2" : `${k}`));
const points = heights.map((h,i) => `${ex(i === heights.length-1 ? 42.195 : i).toFixed(2)},${ey(h).toFixed(2)}`).join(" ");
draw(elev,"polygon",{points:`${ex(0)},${ey(0)} ${points} ${ex(42.195)},${ey(0)}`,class:"chart-area"});
draw(elev,"polyline",{points,class:"chart-mark"});
draw(elev,"text",{x:ex(33),y:ey(34.5)-8,"text-anchor":"middle",class:"chart-label"},"≈33 km");
draw(elev,"text",{x:33,y:14,"text-anchor":"end",class:"chart-label"},"m");
draw(elev,"text",{x:704,y:185,"text-anchor":"end",class:"chart-label"},"km");
const chart = document.getElementById("volume-chart");
const vy = km => 135 - km/140*107;
[0,35,70,105,140].forEach(km => {
  draw(chart,"line",{x1:40,x2:701,y1:vy(km),y2:vy(km),class:"chart-grid"});
  draw(chart,"text",{x:34,y:vy(km)+4,"text-anchor":"end",class:"chart-label"},`${km}`);
});
weeks.forEach((week,i) => {
  const km = total(week);
  const x = 56+i*54;
  draw(chart,"rect",{x,y:vy(km),width:29,height:vy(0)-vy(km),rx:4,class:`chart-bar${i === 11 ? " race" : i >= 9 ? " taper" : ""}`});
  draw(chart,"text",{x:x+14.5,y:vy(km)-5,"text-anchor":"middle",class:"chart-label"},volume(km));
  draw(chart,"text",{x:x+14.5,y:154,"text-anchor":"middle",class:"chart-label"},`${i+1}`);
});
