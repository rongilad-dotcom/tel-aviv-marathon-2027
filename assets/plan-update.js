const formatter = new Intl.DateTimeFormat("en-GB", {timeZone:"Asia/Jerusalem",year:"numeric",month:"2-digit",day:"2-digit"});
export const israelDay = instant => formatter.format(instant).split("/").reverse().join("-");
export const isPilatesDay = weekday => weekday === 0 || weekday === 3;
export function shiftDay(key, count) {
  const date = new Date(`${key}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate()+count);
  return date.toISOString().slice(0,10);
}

export function revisedRun(original, day, km) {
  const [planned, kind] = original;
  if (!Number.isInteger(km) || km < 0 || km >= planned || kind === "race") return original;
  if (km < 4) return [0,"rest","יום מנוחה. אין להשלים את המרחק שהוחמץ."];
  if (day === 5 && planned >= 23) return [km,"long","ריצה ארוכה וקלה במרחק מופחת, ללא האצה בסיום."];
  if (kind === "quality") return [km,"easy","ריצה קלה במקום אימון האיכות; ללא חזרות או מקטעי מרתון."];
  return [km,kind === "recovery" ? "recovery" : "easy","ריצה קלה במרחק מופחת, ללא האצות או תוספות."];
}
