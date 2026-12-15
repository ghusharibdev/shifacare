import { CalendarDays, ChevronRight } from "lucide-react";
import { addDays, dayOf, doctors, timeOf } from "../../lib/clinic";
import type { Appointment } from "../../lib/types";

export function shortDate(day: string, options: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) {
  return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(new Date(day + "T12:00:00Z"));
}

export function ClinicCalendar({ today, appointments }: { today: string; appointments: Appointment[] }) {
  const day = new Date(today + "T12:00:00Z").getUTCDay();
  const monday = addDays(today, -((day + 6) % 7));
  const week = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  const booked = appointments.filter(appointment => appointment.status === "BOOKED");
  return <div className="week-card">
    <div className="week-header"><span><CalendarDays size={16} /> Clinic week</span><b>{shortDate(today, {month: "long", year: "numeric"})}</b></div>
    <div className="week-grid">
      {week.map((date, index) => {
        const hasAppointment = booked.some(item => dayOf(item.start) === date);
        const className = ["week-day", date === today ? "today" : "", index >= 5 ? "weekend" : "", hasAppointment ? "has-appointment" : ""].join(" ");
        return <div key={date} className={className} aria-label={shortDate(date) + (hasAppointment ? ", appointment booked" : "")}>
          <span>{["M","T","W","T","F","S","S"][index]}</span><strong>{Number(date.slice(-2))}</strong><i />
        </div>;
      })}
    </div>
  </div>;
}

export function AppointmentCard({ appointment, onManage }: { appointment: Appointment; onManage: () => void }) {
  const doctor = doctors.find(item => item.id === appointment.doctor)!;
  const day = dayOf(appointment.start);
  return <button className="appointment-card" onClick={onManage}>
    <span className="appointment-date"><strong>{Number(day.slice(-2))}</strong><span>{shortDate(day, {month: "short"})}</span></span>
    <span className="appointment-details"><strong>{doctor.name}</strong><span>{doctor.speciality}</span><span>{shortDate(day)} · {timeOf(appointment.start)}</span></span>
    <ChevronRight size={16} className="appointment-arrow" aria-hidden />
  </button>;
}
