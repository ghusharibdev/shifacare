"use client";

import { ArrowDownRight, ArrowRight, ArrowUp, CalendarDays, Check, CircleAlert, Clock3, MoveRight, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { dateLabel, dayOf, doctors, slotLabel, timeOf } from "../../lib/clinic";
import type { Account, Message, PatientData } from "../../lib/types";
import { AppointmentCard, ClinicCalendar } from "./day-card";

function ProposalCard({ entry, disabled, decide }: { entry: Message; disabled: boolean; decide: (id: string, accept: boolean) => void }) {
  const proposal = entry.proposal!;
  const open = entry.proposalState === "pending";
  const doctor = doctors.find(item => item.id === proposal.doctor)!;
  const description = { book: "Confirm booking", reschedule: "Confirm reschedule", cancel: "Confirm cancellation" };
  const proposedLabel = proposal.operation === "book" ? "Appointment" : "New time";
  return <div className="confirmation-card">
    <div className="confirmation-top">
      <div className="confirmation-icon"><CalendarDays size={17} /></div>
      <div><strong>{description[proposal.operation]}</strong><small>{doctor.name} · {doctor.speciality}</small></div>
    </div>
    <div className="confirmation-times">
      {proposal.oldStart && <div><span>{proposal.operation === "cancel" ? "Appointment" : "Current"}</span>
        <strong>{dateLabel(dayOf(proposal.oldStart))}</strong><span>{timeOf(proposal.oldStart)}</span></div>}
      {proposal.oldStart && proposal.newStart && <MoveRight className="confirm-arrow" size={16} />}
      {proposal.newStart && <div><span>{proposedLabel}</span><strong>{dateLabel(dayOf(proposal.newStart))}</strong><span>{timeOf(proposal.newStart)}</span></div>}
    </div>
    {open ? <div className="confirm-actions">
      <button className="button primary" disabled={disabled} onClick={() => decide(proposal.id, true)}>
        <Check size={17} /> {proposal.operation === "cancel" ? "Confirm cancellation" : "Confirm"}
      </button>
      <button className="button outline" disabled={disabled} onClick={() => decide(proposal.id, false)}>
        <X size={16} /> {proposal.operation === "cancel" ? "Keep appointment" : "Cancel"}
      </button>
    </div> : <span className="proposal-state">{entry.proposalState === "confirmed" ? "Confirmed" : entry.proposalState === "stale" ? "Expired" : "Dismissed"}</span>}
  </div>;
}

function MessageRow({ entry, choicesActive, disabled, choose, decide }: {
  entry: Message; choicesActive: boolean; disabled: boolean;
  choose: (id: string) => void; decide: (id: string, accept: boolean) => void;
}) {
  if (entry.role === "user") return <div className="message user-message"><div className="bubble">{entry.text}</div></div>;
  const emergency = entry.kind === "emergency";
  const success = entry.kind === "success";
  return <div className={"message assistant-message " + (emergency ? "emergency-message" : success ? "success-message" : "")}>
    <div className="message-avatar">{emergency ? <CircleAlert size={17} /> : success ? <Check size={17} /> : <Sparkles size={16} />}</div>
    <div className="message-content">
      <div className="bubble">{entry.text}</div>
      {entry.degraded && <span className="degraded">AI is temporarily unavailable. Basic scheduling is available.</span>}
      {entry.proposal && <ProposalCard entry={entry} disabled={disabled} decide={decide} />}
      {entry.choices?.length ? <div className="slot-options">{entry.choices.map(choice =>
        <button className="slot-chip" disabled={disabled || !choicesActive} key={choice.id} onClick={() => choose(choice.id)}>
          <Clock3 size={15} /><span>{choice.label}</span><ArrowRight className="slot-arrow" size={15} />
        </button>
      )}</div> : null}
    </div>
  </div>;
}

export default function Patient({ account, data, waiting, error, optimistic, send, choose, decide, refresh }: {
  account: Account; data?: PatientData; waiting: string; error: string; optimistic: string;
  send: (text: string) => void; choose: (choiceId: string) => void; decide: (id: string, accept: boolean) => void; refresh: () => void;
}) {
  const [tab, setTab] = useState("chat");
  const [input, setInput] = useState("");
  const composer = useRef<HTMLInputElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const messages = data?.messages ?? [];
  const booked = data?.appointments.filter(item => item.status === "BOOKED") ?? [];
  const cancelled = data?.appointments.filter(item => item.status === "CANCELLED") ?? [];
  const firstName = account.name.split(" ")[0];

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [data, waiting, optimistic, tab]);

  function submit(value: string) {
    if (!value.trim() || waiting || !data) return;
    setInput("");
    setTab("chat");
    send(value.trim());
  }

  return <main className="workspace">
    <div className="workspace-head">
      <div><p className="kicker"><span /> PATIENT PORTAL</p><h1>Hi, {firstName}.</h1><p>Manage your visits with ShifaCare Family Clinic.</p></div>
      {data && <div className="date-badge"><CalendarDays size={17} /> <span><small>CLINIC DATE</small>{dateLabel(data.today)}</span></div>}
    </div>
    <div className="mobile-tabs" aria-label="Patient views">
      <button aria-pressed={tab === "chat"} onClick={() => setTab("chat")}><Sparkles size={16} /> Assistant</button>
      <button aria-pressed={tab === "appointments"} onClick={() => setTab("appointments")}><CalendarDays size={16} /> My appointments</button>
    </div>
    {error && <div role="alert" className="inline-error"><CircleAlert size={17} />{error}<button onClick={refresh}>Refresh</button></div>}
    <div className="patient-grid">
      <section className={"panel chat-panel " + (tab !== "chat" ? "mobile-hidden" : "")} aria-labelledby="assistant-heading">
        <header className="panel-header"><div className="panel-icon"><Sparkles size={21} /></div><div>
          <h2 id="assistant-heading">Booking assistant</h2><p>English &amp; Roman Urdu</p></div>
          <span className="assistant-label"><span /> Scheduling</span>
        </header>
        <div className="transcript" role="log" aria-label="Booking conversation">
          {!data && !error && <div className="loading-block"><span className="spinner" /> Loading your clinic account…</div>}
          {data && !messages.length && <div className="chat-welcome">
            <div className="welcome-icon"><Sparkles size={24} /></div>
            <h3>How can I help?</h3>
            <p>Tell me who you’d like to see and when. I’ll check the clinic schedule and ask you to confirm.</p>
            <div className="suggestions">
              {(booked.length ? ["Show my appointments", "Move my appointment to Friday, same time"] : ["Book a dentist tomorrow at 4", "Book a general physician on Friday"]).map(prompt =>
                <button type="button" key={prompt} onClick={() => submit(prompt)} disabled={!!waiting}><ArrowDownRight size={15} />{prompt}</button>
              )}
            </div>
          </div>}
          {messages.map((entry, index) => <MessageRow key={entry.id} entry={entry} choicesActive={index === messages.length - 1}
            disabled={!!waiting} choose={choose} decide={decide} />)}
          {optimistic && <div className="message user-message"><div className="bubble">{optimistic}</div></div>}
          {waiting && <div className="message assistant-message progress-message" role="status">
            <div className="message-avatar"><Sparkles size={16} /></div><div className="bubble"><span className="spinner" />{waiting}</div>
          </div>}
          <div ref={bottom} />
        </div>
        <form className="composer" onSubmit={event => { event.preventDefault(); submit(input); }}>
          <div className="composer-field">
            <label className="sr-only" htmlFor="message">Message the booking assistant</label>
            <input id="message" ref={composer} autoComplete="off" value={input} maxLength={600} onChange={event => setInput(event.target.value)} placeholder="Ask to book, move, or cancel a visit…" />
            <button className="send-button" aria-label="Send message" type="submit" disabled={!input.trim() || !!waiting || !data}><ArrowUp size={20} /></button>
          </div>
        </form>
      </section>
      <aside className={"panel appointments-panel " + (tab !== "appointments" ? "mobile-hidden" : "")} aria-labelledby="appointments-heading">
        <header className="panel-header"><div className="panel-icon muted"><CalendarDays size={20} /></div><div>
          <h2 id="appointments-heading">My appointments</h2><p>{booked.length} upcoming {booked.length === 1 ? "visit" : "visits"}</p></div></header>
        <div className="appointments-body">
          {data && <ClinicCalendar today={data.today} appointments={data.appointments} />}
          <div className="section-label">UPCOMING</div>
          {booked.map(appointment => <AppointmentCard key={appointment.id} appointment={appointment} onManage={() => {
            setTab("chat");
            setInput(`Move my appointment with ${doctors.find(item => item.id === appointment.doctor)!.name} from ${dayOf(appointment.start)} to `);
            setTimeout(() => composer.current?.focus(), 0);
          }} />)}
          {data && !booked.length && <div className="empty-state"><CalendarDays size={21} /><b>No upcoming visits</b><span>Start in the assistant to find a time.</span></div>}
          {cancelled.length > 0 && <details className="cancelled-list"><summary>Cancelled visits ({cancelled.length})</summary>
            {cancelled.map(item => <p key={item.id}>{doctors.find(d => d.id === item.doctor)?.name} · {slotLabel(item.start)}</p>)}
          </details>}
        </div>
      </aside>
    </div>
    <footer className="workspace-footer"><span>ShifaCare Family Clinic · Islamabad</span><span>All times shown in Pakistan Standard Time</span></footer>
  </main>;
}
