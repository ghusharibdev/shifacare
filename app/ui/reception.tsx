"use client";
import { CalendarDays, ChevronDown, CircleAlert, Clock3, FilterX, History as HistoryIcon, RefreshCw, RotateCcw } from "lucide-react";
import { useState } from "react";
import { dateLabel, dayOf, doctors, slotLabel, timeOf } from "../../lib/clinic";
import type { ReceptionData } from "../../lib/types";
import { shortDate } from "./day-card";

export default function Reception({ data, error, waiting, refresh, reset }: {
  data?: ReceptionData; error: string; waiting: string; refresh: () => Promise<void>; reset: () => Promise<boolean>;
}) {
  const [doctor, setDoctor] = useState("");
  const [date, setDate] = useState("");
  const [resetOpen, setResetOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const items = data?.appointments.filter(item => (!doctor || item.doctor === doctor) && (!date || dayOf(item.start) === date)) ?? [];
  const active = data?.appointments.filter(item => item.status === "BOOKED") ?? [];
  const history = data?.history.filter(item => (!doctor || item.doctor === doctor)
    && (!date || [item.oldStart, item.newStart].some(start => start && dayOf(start) === date))) ?? [];

  return <main className="workspace reception-workspace">
    <div className="workspace-head"><div><p className="kicker"><span /> RECEPTION PORTAL</p><h1>Appointment desk</h1><p>Coordinate the clinic schedule and follow patient changes.</p></div>
      <div className="reception-actions">
        <button className="button outline" onClick={() => void refresh()} disabled={!!waiting}><RefreshCw size={16} /> Refresh</button>
        <button className="button outline" onClick={() => setResetOpen(true)} disabled={!!waiting || !data}><RotateCcw size={16} /> Reset demo data</button>
      </div>
    </div>
    {error && <div className="inline-error" role="alert"><CircleAlert size={17} />{error}</div>}
    {notice && <div className="reset-notice" role="status">{notice}</div>}
    <div className="reception-stats">
      <div className="stat"><div className="panel-icon"><CalendarDays size={19} /></div><div><span>Booked appointments</span><strong>{data ? active.length : "—"}</strong></div></div>
      <div className="stat"><div className="panel-icon muted"><HistoryIcon size={19} /></div><div><span>Recorded changes</span><strong>{data ? data.history.length : "—"}</strong></div></div>
      <div className="stat"><div className="panel-icon muted"><Clock3 size={19} /></div><div><span>Clinic date</span><strong className="stat-date">{data ? dateLabel(data.today) : "—"}</strong></div></div>
    </div>
    <section className="panel reception-table">
      <header className="panel-header table-header"><div><h2>All appointments</h2><p>{items.length} {items.length === 1 ? "result" : "results"}</p></div>
        <div className="filters">
          <label><span>Doctor</span><div className="select-wrap"><select value={doctor} onChange={event => setDoctor(event.target.value)}>
            <option value="">All doctors</option>{doctors.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select><ChevronDown size={15} aria-hidden /></div></label>
          <label><span>Date</span><input type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
          {(doctor || date) && <button className="icon-button" aria-label="Clear filters" onClick={() => { setDoctor(""); setDate(""); }}><FilterX size={17} /></button>}
        </div>
      </header>
      <div className="table-scroll"><table><thead><tr><th>Patient</th><th>Doctor</th><th>Date</th><th>Time</th><th>Status</th></tr></thead>
        <tbody>
          {items.map(item => {
            const clinician = doctors.find(d => d.id === item.doctor)!;
            return <tr key={item.id}><td><b>{item.patient}</b></td><td><b>{clinician.name}</b><small>{clinician.speciality}</small></td>
              <td>{shortDate(dayOf(item.start), { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</td>
              <td>{timeOf(item.start)}</td>
              <td><span className={"status-pill " + (item.status === "CANCELLED" ? "cancelled" : "")}><i />{item.status === "BOOKED" ? "Booked" : "Cancelled"}</span></td></tr>;
          })}
          {!items.length && <tr><td colSpan={5} className="empty-table">{waiting || (data ? "No appointments match these filters." : "Loading appointments…")}</td></tr>}
        </tbody>
      </table></div>
    </section>
    <section className="panel history-panel"><header className="panel-header"><div className="panel-icon muted"><HistoryIcon size={19} /></div><div><h2>Change history</h2><p>Confirmed patient actions</p></div></header>
      {history.length ? <ul className="history-list">{history.map(item => <li key={item.id}>
        <span className="history-marker"><HistoryIcon size={16} /></span>
        <div><strong>{item.patient} {item.operation === "book" ? "booked" : item.operation === "reschedule" ? "rescheduled" : "cancelled"} with {doctors.find(d => d.id === item.doctor)?.name}</strong>
          {item.oldStart && <span>{item.operation === "reschedule" ? "From " : ""}{slotLabel(item.oldStart)}</span>}
          {item.newStart && <span>{item.oldStart ? "To " : ""}{slotLabel(item.newStart)}</span>}
        </div>
      </li>)}</ul> : <p className="history-empty">No appointment changes yet.</p>}
    </section>
    <footer className="workspace-footer"><span>ShifaCare Family Clinic · Islamabad</span><span>All times shown in Pakistan Standard Time</span></footer>
    {resetOpen && <div className="dialog-backdrop" onClick={() => !waiting && setResetOpen(false)}><dialog className="reset-dialog" aria-labelledby="reset-title" open onClick={event => event.stopPropagation()} onKeyDown={event => { if (event.key === "Escape" && !waiting) setResetOpen(false); }}>
      <div className="panel-icon"><RotateCcw size={20} /></div><h2 id="reset-title">Reset demo data?</h2>
      <p>This clears all changes and conversations and restores the three original appointments.</p>
      {error && <p className="dialog-error" role="alert">{error}</p>}
      <div className="confirm-actions"><button autoFocus className="button outline" disabled={!!waiting} onClick={() => setResetOpen(false)}>Keep data</button>
        <button className="button primary" disabled={!!waiting} onClick={async () => {
          if (await reset()) { setResetOpen(false); setDoctor(""); setDate(""); setNotice("Demo reset. The three original appointments have been restored."); }
        }}>{waiting || "Reset demo data"}</button>
      </div>
    </dialog></div>}
  </main>;
}
