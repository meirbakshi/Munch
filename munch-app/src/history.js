import { addDays, dow, weekStart } from "./calc.js";

/*
 * Which past days a message points to: "קפה כמו אתמול", "פשטידה כמו בשבת", "כמו ביום שלישי שעבר", "כמו ב-12.12".
 * Everything is relative to the day being logged, and always before it.
 *   a weekday alone, or "האחרון/ה":  the latest one
 *   "שעבר/ה" or "הקודם/ת":           the one before the latest
 * On that same weekday "today" isn't a past day, so both mean a week ago.
 */

const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
const MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
const NUMBERS = { שני: 2, שלושה: 3, שלוש: 3, ארבעה: 4, ארבע: 4, חמישה: 5, חמש: 5, שישה: 6, שש: 6, שבעה: 7, שבע: 7 };
const S = "(?<![א-ת])", E = "(?![א-ת])"; // Hebrew word edges (\b knows only Latin letters)

// "שני", "חמישי" are also ordinary words, so a weekday other than שבת needs "יום" or a joined ב/מ/כב
const WEEKDAY = new RegExp(
  `${S}(?:(?:[ובכלמש]{0,3}יום\\s+|ו?ש?כ?[במ])(${DAYS.slice(0, 6).join("|")})|[ובכלמש]{0,3}(?:יום\\s+)?(שבת))${E}` +
  `(?:\\s+(?:(ב?שבוע\\s+(?:שעבר|הקודם)|של\\s+(?:ה)?שבוע\\s+(?:שעבר|הקודם))|(ש?עברה?|הקודמת|הקודם)|לפני\\s+(שבועיים|שבוע))${E})?`, "g");
const AGO = new RegExp(`${S}(?:מ?לפני)\\s+(?:(יומיים)|(שבועיים)|(שבוע)|(\\d+|${Object.keys(NUMBERS).join("|")})\\s+(ימים|שבועות))${E}`, "g");
const LAST_WEEK = new RegExp(`${S}[במ]?ה?שבוע\\s+(?:שעבר|הקודם)${E}`, "g");
const NUMERIC = new RegExp(`${S}[במ]ה?[-־ ]?(\\d{1,2})[./](\\d{1,2})(?:[./](\\d{4}|\\d{2}))?(?![\\d.,]*\\d|\\s*%|\\s*(?:גרם|גר|ג|קג|מל|ליטר)${E})`, "g");
const NAMED = new RegExp(`(?<!\\d)(\\d{1,2})\\s+[בל]?(${MONTHS.join("|")})${E}(?:\\s+(\\d{4}))?`, "g");

const pad = (n) => String(n).padStart(2, "0");
/** The latest such date before `date` (or the exact one, when a year was given). */
function calendarDate(day, month, year, date) {
  const make = (y) => {
    const d = new Date(y, month - 1, day, 12);
    return d.getMonth() === month - 1 && d.getDate() === day ? `${y}-${pad(month)}-${pad(day)}` : null;
  };
  if (year) return make(year < 100 ? 2000 + year : year);
  const y = Number(date.slice(0, 4)), s = make(y);
  return s && s < date ? s : make(y - 1);
}

/** The past days mentioned in `text`: [{phrase, date}], in the order they appear, each day once. */
export function mentionedDays(text, date) {
  let rest = String(text || "");
  const found = [];
  // each phrase is blanked out once read, so "בשבוע שעבר" isn't read again after "ביום שלישי בשבוע שעבר"
  const take = (re, fn) => {
    rest = rest.replace(re, (...m) => {
      const at = m[m.length - 2], days = [].concat(fn(m) || []).filter((d) => d && d < date);
      days.forEach((d) => found.push({ at, phrase: m[0].trim(), date: d }));
      return days.length ? "#".repeat(m[0].length) : m[0];
    });
  };
  take(WEEKDAY, (m) => {
    const i = DAYS.indexOf(m[1] || m[2]);
    if (m[3]) return addDays(weekStart(date), i - 7);
    const back = (dow(date) - i + 7) % 7;
    const latest = addDays(date, -(back || 7));
    if (m[4]) return back ? addDays(latest, -7) : latest;
    if (m[5]) return addDays(back ? latest : date, m[5] === "שבוע" ? -7 : -14);
    return latest;
  });
  take(AGO, (m) => {
    const n = m[4] ? Number(m[4]) || NUMBERS[m[4]] : 0;
    return addDays(date, -(m[1] ? 2 : m[2] ? 14 : m[3] ? 7 : m[5] === "ימים" ? n : n * 7));
  });
  take(LAST_WEEK, () => Array.from({ length: 7 }, (_, i) => addDays(weekStart(date), i - 7)));
  take(new RegExp(`${S}[ובכלמש]{0,3}שלשום${E}`, "g"), () => addDays(date, -2));
  take(new RegExp(`${S}[ובכלמש]{0,3}(?:אתמול|אמש)${E}`, "g"), () => addDays(date, -1));
  take(NUMERIC, (m) => calendarDate(+m[1], +m[2], +m[3] || 0, date));
  take(NAMED, (m) => calendarDate(+m[1], MONTHS.indexOf(m[2]) + 1, +m[3] || 0, date));
  const seen = new Set();
  return found.sort((a, b) => a.at - b.at || a.date.localeCompare(b.date))
    .filter((x) => !seen.has(x.date) && seen.add(x.date)).map(({ phrase, date }) => ({ phrase, date }));
}

/** A logged item again, at another amount: its own values, scaled. Null when the two sizes can't be compared. */
export function again(orig, { amount, unit, grams }, sameUnit) {
  const k = sameUnit(unit, orig.unit) && orig.amount > 0 ? amount / orig.amount : grams > 0 && orig.grams > 0 ? grams / orig.grams : null;
  if (!k) return null;
  const r1 = (n) => Math.round((Number(n) || 0) * k * 10) / 10;
  return {
    name: orig.name, amount, unit, grams: orig.grams > 0 ? r1(orig.grams) : grams,
    calories: Math.round((Number(orig.calories) || 0) * k), carbs: r1(orig.carbs), protein: r1(orig.protein), fat: r1(orig.fat), fiber: r1(orig.fiber),
  };
}
