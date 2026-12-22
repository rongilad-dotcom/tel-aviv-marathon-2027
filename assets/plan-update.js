const formatter = new Intl.DateTimeFormat("en-GB", {timeZone:"Asia/Jerusalem",year:"numeric",month:"2-digit",day:"2-digit"});
export const israelDay = instant => formatter.format(instant).split("/").reverse().join("-");
export const isPilatesDay = weekday => weekday === 0 || weekday === 3;
export function shiftDay(key, count) {
  const date = new Date(`${key}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate()+count);
  return date.toISOString().slice(0,10);
}

export function weeklyForecast(keys, days, today, update, done) {
  if (keys.at(-1) < today) return null;
  if (keys[0] <= today && (!update || update.asOf < shiftDay(today,-1))) return null;
  // Keep today's prescription only until a run is recorded. Never carry missed days forward.
  const remaining = days.reduce((sum,[km],i) => {
    const day = keys[i];
    return day > today || (day === today && !update.actual[day]) ? sum+km : sum;
  },0);
  return {remaining, projected:done+remaining};
}

export function revisedRun(original, day, km) {
  const [planned, kind] = original;
  if (!Number.isInteger(km) || km < 0 || km >= planned || kind === "race") return original;
  if (km < 4) return [0,"rest","יום מנוחה. אין להשלים את המרחק שהוחמץ."];
  if (day === 5 && planned >= 23) return [km,"long","ריצה ארוכה וקלה במרחק מופחת, ללא האצה בסיום."];
  if (kind === "quality") return [km,"easy","ריצה קלה במקום אימון האיכות; ללא חזרות או מקטעי מרתון."];
  return [km,kind === "recovery" ? "recovery" : "easy","ריצה קלה במרחק מופחת, ללא האצות או תוספות."];
}
