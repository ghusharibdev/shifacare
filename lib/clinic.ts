export const clinicZone = "Asia/Karachi";

export const doctors = [
  { id: "nadia", name: "Dr. Nadia Rehman", speciality: "General Physician", days: [1, 2, 3, 4, 5], hours: [10, 13], schedule: "Mon–Fri · 10:00–13:00", initials: "NR" },
  { id: "kashif", name: "Dr. Kashif Mir", speciality: "Dentist", days: [1, 3, 5], hours: [15, 18], schedule: "Mon, Wed, Fri · 15:00–18:00", initials: "KM" },
  { id: "amna", name: "Dr. Amna Farooq", speciality: "Paediatrician", days: [2, 4], hours: [11, 14], schedule: "Tue, Thu · 11:00–14:00", initials: "AF" }
] as const;

export type Doctor = typeof doctors[number];
export type DoctorId = Doctor["id"];

export function clinicToday() {
  return process.env.CLINIC_TODAY || "2026-12-15";
}

const dayFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: clinicZone, year: "numeric", month: "2-digit", day: "2-digit"
});
const timeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: clinicZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23"
});
const fullDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: clinicZone, weekday: "long", day: "numeric", month: "long", year: "numeric"
});

export const dayOf = (value: string | Date) => dayFormat.format(new Date(value));
export const timeOf = (value: string | Date) => timeFormat.format(new Date(value));
export const dateLabel = (day: string) => fullDate.format(new Date(day + "T12:00:00+05:00"));
export const slotLabel = (value: string) => dateLabel(dayOf(value)) + " at " + timeOf(value);
export const weekday = (day: string) => new Date(day + "T12:00:00Z").getUTCDay();

export function addDays(day: string, amount: number) {
  const date = new Date(day + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

export function slotInstant(day: string, hhmm: string) {
  return new Date(day + "T" + hhmm + ":00+05:00").toISOString();
}

export function validDate(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day + "T12:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === day;
}

export function scheduledSlots(doctor: Doctor, day: string, today: string): string[] {
  if (!validDate(day) || day < today || !(doctor.days as readonly number[]).includes(weekday(day))) return [];
  const results = [];
  for (let hour = doctor.hours[0]; hour < doctor.hours[1]; hour++) {
    for (const minute of ["00", "30"]) {
      const time = String(hour).padStart(2, "0") + ":" + minute;
      if (day > today || time >= "09:00") results.push(slotInstant(day, time));
    }
  }
  return results;
}
