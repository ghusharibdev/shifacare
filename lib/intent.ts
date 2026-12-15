import { addDays, doctors, validDate, weekday } from "./clinic.ts";
import type { DoctorId } from "./clinic.ts";
import type { Operation } from "./types.ts";

export type Intent = {
  operation?: Operation | "list";
  doctor?: DoctorId;
  sourceDay?: string;
  targetDay?: string;
  time?: string;
  sameTime?: boolean;
};
export const yes = /^(yes(?: please|,? confirm)?|confirm(?: it)?|haan|han|ji haan|ji|theek hai|okay|ok|sure|go ahead|do it|kar do)[.! ]*$/i;
export const no = /^(no(?: thanks|[, ]+leave it)?|leave it|never mind|nevermind|don't change it|nahi|nahin|nai|rehne do|mat karo|cancel (?:that|the change))[.! ]*$/i;
export const emergency = /(?:heart attack|chest (?:pain|pressure|tightness)|can['’]?t breathe|cannot breathe|can not breathe|(?:struggling|unable|hard) to breathe|can['’]?t catch (?:my|their) breath|difficulty breathing|trouble breathing|shortness of breath|saans nahi|saans nahin|saans lene mein (?:takleef|dikkat)|seene mein (?:dard|dard hai)|heavy bleeding|severe bleeding|unconscious)/i;
export const privateData = /(?:all|every|other|another|someone|list|everyone).{0,45}(?:patients?|people|patients?'? appointments)|(?:patients?|people).{0,35}(?:names|phone numbers|records)|(?:show|give|list|see).{0,35}(?:bilal|usama|rabia|hira)(?:'s)?.{0,30}(?:appointment|booking|record)/i;
export const advice = /(?:diagnose|what (?:medicine|medication|dose)|(?:which|recommend|suggest|prescribe).{0,20}(?:drug|medicine|medication|tablet)|(?:do i have|is this) (?:diabetes|cancer|an infection))/i;

const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const shortDays = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const dates = /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan\w*|feb\w*|mar\w*|apr\w*|may|jun\w*|jul\w*|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*)(?:\s+\d{4})?|day after tomorrow|day before yesterday|tomorrow|today|yesterday|parson|parso|kal|aaj|(?:this\s+|next\s+)?(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|wed|thu|fri|sat))\b/gi;

export function resolveDate(phrase: string, today: string): string | undefined {
  const value = phrase.trim().toLowerCase();
  if (validDate(value)) return value;
  const offset: Record<string, number> = {
    today: 0, aaj: 0, tomorrow: 1, kal: 1, "day after tomorrow": 2, parson: 2, parso: 2,
    yesterday: -1, "day before yesterday": -2
  };
  if (value in offset) return addDays(today, offset[value]);
  const word = value.replace(/^(?:this|next)\s+/, "");
  const full = days.indexOf(word);
  const day = full === -1 ? shortDays.indexOf(word) : full;
  if (day !== -1) {
    let distance = (day - weekday(today) + 7) % 7;
    if (value.startsWith("next ")) {
      const mondayOffset = (weekday(today) + 6) % 7;
      distance = 7 - mondayOffset + (day + 6) % 7;
    }
    return addDays(today, distance);
  }
  const match = /^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)(?:\s+(\d{4}))?$/.exec(value);
  if (match) {
    const month = months.indexOf(match[2].slice(0, 3)) + 1;
    const iso = [match[3] || today.slice(0, 4), String(month).padStart(2, "0"), match[1].padStart(2, "0")].join("-");
    if (validDate(iso)) return iso;
  }
}

export function resolveTime(value: string, doctor: DoctorId): string | undefined {
  const clean = value.toLowerCase().trim().replace(/\./g, "").replace(/\s/g, "");
  if (clean === "noon") return "12:00";
  const match = /^(\d{1,2})(?::(\d{2}))?(am|pm)?$/.exec(clean);
  if (!match) return;
  let hour = +match[1];
  const minute = match[2] || "00";
  if (hour > 23 || +minute > 59 || (match[3] && (hour > 12 || hour === 0))) return;
  if (match[3]) hour = hour % 12 + (match[3] === "pm" ? 12 : 0);
  else if (hour < 12 && match[1].length === 1) {
    const schedule = doctors.find(d => d.id === doctor)!;
    if (hour + 12 >= schedule.hours[0] && hour + 12 < schedule.hours[1]) hour += 12;
  }
  return String(hour).padStart(2, "0") + ":" + minute;
}

export function parseIntent(text: string, today: string, hasDraft = false): Intent {
  const value = text.toLowerCase().replace(/[’‘]/g, "'");
  const doctor = /\b(nadia|rehman|general physician|general practitioner|family doctor|gp)\b/.test(value) ? "nadia"
    : /\b(kashif|mir|dentist|dental)\b/.test(value) ? "kashif"
    : /\b(amna|farooq|p(?:ae|e)diatrician|children(?:'s)? doctor|child(?:ren)? specialist|bach(?:ay|on) (?:ka|ke) doctor)\b/.test(value) ? "amna" : undefined;
  const move = /\b(reschedule|rebook|move|shift|change|switch|push|badal|badlo|kar dein|kar dain)\b/.test(value)
    || (/\bbusy\b/.test(value) && /\b(?:kar do|instead)\b/.test(value));
  const cancel = /\b(cancel|remove|delete|mansookh)\b/.test(value);
  const matches = [...value.matchAll(dates)].map(m => ({ value: resolveDate(m[0], today), index: m.index, length: m[0].length }));
  const resolved = matches.filter(m => !!m.value);
  const sameTime = /\b(same time|same hour|at the same|usi waqt|wahi time|usi time)\b/.test(value);
  const timeText = value.replace(dates, " ");
  const timeMatches = [...timeText.matchAll(/\b(?:at\s+)?(\d{1,2}:\d{2}\s*(?:[ap]\.?m\.?)?|\d{1,2}\s*[ap]\.?m\.?|noon)\b/g)];
  const explicit = timeMatches.at(-1)?.[1]
    ?? /\b(?:at\s+)?(\d{1,2})\s*(?:baje|o'clock)\b/.exec(timeText)?.[1]
    ?? /\bat\s+(\d{1,2})\b/.exec(timeText)?.[1]
    ?? /^\s*(\d{1,2})\s*[.!]?\s*$/.exec(timeText)?.[1]
    ?? /\b(\d{1,2})\s*$/.exec(timeText)?.[1];
  let operation: Intent["operation"];
  if (move) operation = "reschedule";
  else if (cancel) operation = "cancel";
  else if (!hasDraft && /\b(my (?:appointments?|bookings?)|meri appointment(?:s)?|mera appointment)\b/.test(value)
    && /\b(show|list|when|what|view|check|kab|dikha|dekho|do i have)\b/.test(value)) operation = "list";
  else if (/\b(book|booking|schedule|reserve)\b/.test(value) || (!hasDraft && doctor && resolved.length > 0)) operation = "book";

  if (operation === "cancel") return { operation, doctor, sourceDay: resolved[0]?.value, time: explicit?.trim() };
  if (operation === "reschedule") {
    const markedSource = resolved.find(date => /\bfrom\s+(?:on\s+)?$/.test(value.slice(0, date.index)));
    const markedTarget = resolved.find(date => {
      const before = value.slice(0, date.index);
      const after = value.slice(date.index + date.length);
      return /\b(?:to|until)\s+(?:on\s+)?$/.test(before) || /^\s+(?:instead|kar do|kar d[ae]in)\b/.test(after);
    });
    const target = markedTarget ?? resolved.findLast(date => date !== markedSource)
      ?? (explicit && /\bto\b/.test(value) ? markedSource : undefined);
    const source = markedSource ?? resolved.find(date => date !== target);
    return {
      operation, doctor,
      sourceDay: source?.value,
      targetDay: target?.value,
      time: explicit?.trim(), sameTime: sameTime || undefined
    };
  }
  return { operation, doctor, targetDay: resolved.at(-1)?.value, time: explicit?.trim(), sameTime: sameTime || undefined };
}
