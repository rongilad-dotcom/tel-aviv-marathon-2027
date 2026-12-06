import {heights, paceProfiles, weeks} from "./training-plan.js";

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
const israelDate = new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Jerusalem",year:"numeric",month:"2-digit",day:"2-digit"});
const localDay = instant => israelDate.format(instant).split("/").reverse().join("-");
const todayKey = localDay(new Date());
const activeWeek = weeks.findIndex(week => week.start <= todayKey && dateAt(week.start,week.days.length-1).toISOString().slice(0,10) >= todayKey);
const jumpWeek = activeWeek >= 0 ? activeWeek : todayKey < weeks[0].start ? 0 : weeks.length-1;
const root = document.getElementById("weeks");
root.innerHTML = weeks.map((week,i) => {
  return `
  <details class="week" id="week-${i}" ${i === jumpWeek ? "open" : ""}>
    <summary><span class="counter">ש׳ ${i+1}</span><span class="week-title"><strong>${week.title}</strong><small><bdi>${span(week)}</bdi>${i === activeWeek ? " · השבוע הנוכחי" : ""}</small><small class="friday-summary">שישי · <bdi>${volume(week.days[5][0])}</bdi> ק״מ</small></span><span class="vol"><bdi>${volume(total(week))}</bdi> ק״מ</span><span class="chevron" aria-hidden="true">⌄</span></summary>
    <div class="week-body">
      <p class="muted">${week.focus}</p>
      <div class="days">${week.days.map(([km,kind,text,profile,splits],day) => {
        const time = kind === "rest" ? "ללא ריצה" : kind === "race" ? "07:15 · זינוק" : `${times[day]} · בוקר`;
        const paces = kind === "rest" ? [] : paceProfiles[profile || kind];
        const date = dateAt(week.start,day);
        return `<article class="day ${kind}${day === 5 ? " friday" : ""}" data-day="${dateKey(date)}"><h3>${names[day]} <small><bdi>${shortDate(date)}</bdi></small></h3>
          <p class="run-km"><bdi>${distance(km)}</bdi> <small>ק״מ</small></p><p class="run-time">${time}</p><p class="session">${text}</p>${splits ?? ""}
          ${paces.length ? `<div class="day-paces">${paces.map(([label,pace]) => `<div>${label}: ${/\d:\d{2}/.test(pace) ? `<bdi>${pace}</bdi>` : pace}</div>`).join("")}</div>` : ""}
          ${day === 0 || day === 3 ? `<p class="pilates">פילאטיס <bdi>09:00</bdi>${i === weeks.length-1 ? " · קל" : ""}</p>` : ""}</article>`;
      }).join("")}</div>
    </div>
  </details>`;
}).join("");
document.getElementById("peak").textContent = `${Math.max(...weeks.map(total))} ק״מ`;
const panels = Array.from(root.querySelectorAll(":scope > details"));
const setOpen = state => panels.forEach(panel => panel.open = state);
document.getElementById("all-weeks").addEventListener("click", () => setOpen(true));
document.getElementById("close-weeks").addEventListener("click", () => setOpen(false));
const currentButton = document.getElementById("current-week");
if (activeWeek < 0) currentButton.textContent = jumpWeek === 0 ? "לתחילת התוכנית" : "לשבוע המרוץ";
currentButton.addEventListener("click", () => {
  const panel = panels[jumpWeek];
  panel.open = true;
  panel.querySelector("summary").focus({preventScroll:true});
  panel.scrollIntoView({block:"start"});
});
let printState;
window.addEventListener("beforeprint", () => {
  printState = panels.map(panel => panel.open);
  setOpen(true);
});
window.addEventListener("afterprint", () => {
  if (printState) panels.forEach((panel,i) => panel.open = printState[i]);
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
appearance.addEventListener("change", updateThemeLabel);
updateThemeLabel();
const reveal = new IntersectionObserver(entries => {
  entries.filter(entry => entry.isIntersecting).forEach(entry => {
    entry.target.classList.add("rise");
    reveal.unobserve(entry.target);
  });
},{threshold:0.12});
document.querySelectorAll("main .card").forEach(card => reveal.observe(card));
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
