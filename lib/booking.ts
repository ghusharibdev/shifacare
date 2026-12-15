import { randomUUID } from "node:crypto";
import {
  addDays, clinicToday, dateLabel, dayOf, doctors, scheduledSlots, slotLabel, timeOf, weekday
} from "./clinic";
import type { Doctor, DoctorId } from "./clinic";
import { db, initialize, seedAppointments, type Tx } from "./db";
import { extractIntent } from "./gemini";
import { advice, emergency, no, parseIntent, privateData, resolveTime, yes, type Intent } from "./intent";
import type { Appointment, History, Message, Operation, PatientData, Proposal, ReceptionData } from "./types";

type AppointmentRow = {
  id: string; patient: string; patient_name: string; doctor: DoctorId;
  starts_at: Date; status: Appointment["status"]; revision: number;
};
type ProposalData = Proposal & { sourceId?: string; sourceRevision?: number };
type Offer = { id: string; label: string; patch: Partial<Draft> };
type Draft = Intent & { sourceId?: string; desired?: string; offers?: Offer[] };
type Conversation = { revision: number; draft: Draft | null; active_proposal: string | null };
type ProposalRow = { payload: ProposalData; state: NonNullable<Message["proposalState"]>; result: Message | null };
type Turn = { text: string } | { choiceId: string };
const fresh: Conversation = { revision: 0, draft: null, active_proposal: null };

export class StaleTurn extends Error {}

function clinician(id: DoctorId) { return doctors.find(doctor => doctor.id === id)!; }

function message(text: string, kind: Message["kind"] = "info"): Message {
  return { id: randomUUID(), role: "assistant", text, kind };
}

async function insertMessage(tx: Tx, patient: string, entry: Message) {
  await tx`INSERT INTO messages (patient, payload) VALUES (${patient}, ${tx.json(entry)})`;
}

async function getConversation(tx: Tx, patient: string): Promise<Conversation> {
  const [row] = await tx<Conversation[]>`SELECT revision, draft, active_proposal FROM conversation WHERE patient = ${patient}`;
  return row ?? fresh;
}

async function saveConversation(tx: Tx, patient: string, draft: Draft | null, proposal: string | null = null) {
  const json = draft ? tx.json(draft) : null;
  await tx`INSERT INTO conversation (patient, revision, draft, active_proposal)
    VALUES (${patient}, 1, ${json}, ${proposal})
    ON CONFLICT (patient) DO UPDATE
    SET revision = conversation.revision + 1, draft = EXCLUDED.draft, active_proposal = EXCLUDED.active_proposal`;
}

async function lockedEpoch(tx: Tx) {
  const [result] = await tx<{ epoch: number }[]>`SELECT epoch FROM clinic_state WHERE id = 1 FOR UPDATE`;
  return result.epoch;
}

async function scopedAppointments(tx: Tx, patient: string) {
  return tx<AppointmentRow[]>`SELECT a.*, p.name AS patient_name FROM appointments a
    JOIN accounts p ON p.id = a.patient WHERE a.patient = ${patient} ORDER BY starts_at, id`;
}

function appointmentView(row: AppointmentRow): Appointment {
  return { id: row.id, patient: row.patient_name, doctor: row.doctor, start: row.starts_at.toISOString(), status: row.status };
}

export async function patientData(patient: string): Promise<PatientData> {
  await initialize();
  return db().begin("isolation level repeatable read read only", async tx => {
    const appointments = await scopedAppointments(tx, patient);
    const entries = await tx<{ payload: Message; state: Message["proposalState"] }[]>`
      SELECT m.payload, p.state FROM (
        SELECT seq, payload FROM messages WHERE patient = ${patient} ORDER BY seq DESC LIMIT 100
      ) m LEFT JOIN proposals p ON p.id = m.payload->'proposal'->>'id' AND p.patient = ${patient}
      ORDER BY m.seq
    `;
    return {
      today: clinicToday(), appointments: appointments.map(appointmentView),
      messages: entries.map(({ payload, state }) => state ? { ...payload, proposalState: state } : payload)
    };
  });
}

export async function receptionData(): Promise<ReceptionData> {
  await initialize();
  return db().begin("isolation level repeatable read read only", async tx => {
    const appointments = await tx<AppointmentRow[]>`SELECT a.*, p.name AS patient_name FROM appointments a
      JOIN accounts p ON p.id = a.patient ORDER BY starts_at, a.id`;
    const history = await tx<{
      id: string; operation: Operation; patient: string; doctor: DoctorId;
      old_start: Date | null; new_start: Date | null; changed_at: Date;
    }[]>`SELECT h.*, p.name AS patient FROM appointment_history h JOIN accounts p ON p.id = h.patient
      ORDER BY changed_at DESC LIMIT 75`;
    return { today: clinicToday(), appointments: appointments.map(appointmentView), history: history.map(row => ({
      id: row.id, operation: row.operation, patient: row.patient, doctor: row.doctor,
      oldStart: row.old_start?.toISOString() ?? null, newStart: row.new_start?.toISOString() ?? null, at: row.changed_at.toISOString()
    })) };
  });
}

export async function resetDemo() {
  await initialize();
  await db().begin(async tx => {
    await lockedEpoch(tx);
    await tx`DELETE FROM messages`;
    await tx`DELETE FROM conversation`;
    await tx`DELETE FROM proposals`;
    await tx`DELETE FROM appointments`;
    await seedAppointments(tx);
    await tx`UPDATE clinic_state SET epoch = epoch + 1 WHERE id = 1`;
  });
}

async function dismissPending(tx: Tx, patient: string, id: string | null) {
  if (id) await tx`UPDATE proposals SET state = 'dismissed'
    WHERE id = ${id} AND patient = ${patient} AND state = 'pending'`;
}

async function reserved(tx: Tx, doctor: DoctorId, from: string, exclude?: string) {
  const rows = await tx<{ starts_at: Date }[]>`SELECT starts_at FROM appointments
    WHERE doctor = ${doctor} AND status = 'BOOKED' AND id <> ${exclude ?? ""}
    AND starts_at >= ${from + "T00:00:00+05:00"}
    AND starts_at < ${addDays(from, 15) + "T00:00:00+05:00"}`;
  return new Set(rows.map(row => row.starts_at.toISOString()));
}

async function alternatives(tx: Tx, doctor: Doctor, day: string, requested: string | undefined, source?: AppointmentRow, spreadAcrossDays = false) {
  const today = clinicToday();
  const first = day < today ? today : day;
  const occupied = await reserved(tx, doctor.id, first, source?.id);
  const results: string[] = [];
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  for (let offset = 0; offset < 15 && results.length < 3; offset++) {
    const date = addDays(first, offset);
    const open = scheduledSlots(doctor, date, today).filter(slot => !occupied.has(slot) && slot !== source?.starts_at.toISOString());
    if (requested) open.sort((a, b) => Math.abs(minutes(timeOf(a)) - minutes(requested)) - Math.abs(minutes(timeOf(b)) - minutes(requested)));
    const limit = spreadAcrossDays && results.length === 0 ? 2 : 3 - results.length;
    results.push(...open.slice(0, limit));
  }
  return results;
}

async function offer(tx: Tx, patient: string, draft: Draft, text: string, offers: Offer[]) {
  await saveConversation(tx, patient, { ...draft, offers });
  return { ...message(text, offers.length ? "choices" : "info"), choices: offers.map(({ id, label }) => ({ id, label })) };
}

async function offerSlots(tx: Tx, patient: string, draft: Draft, reason: string, doctor: Doctor, day: string, requested?: string, source?: AppointmentRow, spreadAcrossDays = false) {
  const slots = await alternatives(tx, doctor, day, requested, source, spreadAcrossDays);
  // A new time quoted in chat can be used as shorthand for an offered slot.
  return offer(tx, patient, { ...draft, desired: undefined }, reason + (slots.length ? " Here are the nearest available times." : " The next two weeks have no open slots. Try another date."), slots.map(start => ({
    id: randomUUID(), label: slotLabel(start), patch: { desired: start, targetDay: dayOf(start), time: timeOf(start) }
  })));
}

async function makeProposal(tx: Tx, patient: string, draft: Draft, operation: Operation, doctor: DoctorId, source?: AppointmentRow, target?: string) {
  const proposal: ProposalData = {
    id: randomUUID(), operation, doctor, oldStart: source?.starts_at.toISOString() ?? null, newStart: target ?? null,
    sourceId: source?.id, sourceRevision: source?.revision
  };
  await tx`INSERT INTO proposals (id, patient, payload) VALUES (${proposal.id}, ${patient}, ${tx.json(proposal)})`;
  await saveConversation(tx, patient, draft, proposal.id);
  const name = clinician(doctor).name;
  const text = operation === "book" ? `Book ${name} for ${slotLabel(target!)}?`
    : operation === "reschedule" ? `Move your appointment with ${name} from ${slotLabel(proposal.oldStart!)} to ${slotLabel(target!)}?`
    : `Cancel your appointment with ${name} on ${slotLabel(proposal.oldStart!)}?`;
  const { id, oldStart, newStart } = proposal;
  return { ...message(text, "proposal"), proposal: { id, operation, doctor, oldStart, newStart }, proposalState: "pending" as const };
}

async function evaluate(tx: Tx, patient: string, draft: Draft): Promise<Message> {
  const owned = (await scopedAppointments(tx, patient)).filter(row => row.status === "BOOKED");
  if (!draft.operation) {
    await saveConversation(tx, patient, draft);
    return message("I can book, move, or cancel an appointment. Tell me what you’d like to do.");
  }
  if (draft.operation === "list") {
    await saveConversation(tx, patient, null);
    return message(owned.length
      ? "Your booked appointments:\n" + owned.map(row => `• ${clinician(row.doctor).name} · ${slotLabel(row.starts_at.toISOString())}`).join("\n")
      : "You have no booked appointments. Tell me which doctor you’d like to see and when.");
  }
  let source: AppointmentRow | undefined;
  if (draft.operation !== "book") {
    const candidates = owned.filter(row =>
      (!draft.sourceId || row.id === draft.sourceId) && (!draft.doctor || row.doctor === draft.doctor)
      && (!draft.sourceDay || dayOf(row.starts_at) === draft.sourceDay)
      && (draft.operation !== "cancel" || !draft.time || timeOf(row.starts_at) === resolveTime(draft.time, row.doctor))
    );
    source = candidates[0];
    if (!source) {
      await saveConversation(tx, patient, { ...draft, sourceDay: undefined, sourceId: undefined });
      return message(draft.sourceDay ? `I couldn’t find one of your appointments on ${dateLabel(draft.sourceDay)}. Which appointment should I use?` : "I couldn’t find a matching booked appointment in your account.");
    }
    if (candidates.length > 1) {
      return offer(tx, patient, draft, "Which of your appointments should I use?", candidates.map(row => ({
        id: randomUUID(), label: `${clinician(row.doctor).name} · ${slotLabel(row.starts_at.toISOString())}`, patch: { sourceId: row.id }
      })));
    }
    if (draft.operation === "cancel") return makeProposal(tx, patient, draft, "cancel", source.doctor, source);
  }
  const doctorId = source?.doctor ?? draft.doctor;
  if (!doctorId) {
    return offer(tx, patient, draft, "Which clinician would you like to see?", doctors.map(doctor => ({
      id: randomUUID(), label: `${doctor.name} · ${doctor.speciality}`, patch: { doctor: doctor.id }
    })));
  }
  const doctor = clinician(doctorId);
  if (!draft.targetDay) {
    await saveConversation(tx, patient, { ...draft, sourceId: source?.id });
    return message(`What date works for you with ${doctor.name}?`);
  }

  const day = draft.targetDay;
  const hhmm = draft.desired ? timeOf(draft.desired)
    : draft.time ? resolveTime(draft.time, doctorId) : source ? timeOf(source.starts_at) : undefined;
  const draftForSlot = { ...draft, doctor: doctorId, sourceId: source?.id };
  const today = clinicToday();
  const dow = weekday(day);
  if (day < today) return offerSlots(tx, patient, draftForSlot, `${dateLabel(day)} has already passed for the clinic.`, doctor, day, hhmm, source);
  if (dow === 0 || dow === 6) return offerSlots(tx, patient, draftForSlot, `The clinic is closed on ${dateLabel(day)}.`, doctor, day, hhmm, source);
  if (!(doctor.days as readonly number[]).includes(dow)) {
    return offerSlots(tx, patient, draftForSlot, `${doctor.name} doesn’t work on ${dateLabel(day)}.`, doctor, day, hhmm, source, true);
  }
  if (!hhmm) return offerSlots(tx, patient, draftForSlot, `Choose a time with ${doctor.name} starting from ${dateLabel(day)}.`, doctor, day, undefined, source);
  const destination = scheduledSlots(doctor, day, today).find(slot => timeOf(slot) === hhmm);
  if (!destination) return offerSlots(tx, patient, draftForSlot, `${hhmm} on ${dateLabel(day)} falls outside the available 30-minute clinic times for ${doctor.name}.`, doctor, day, hhmm, source);
  if (destination === source?.starts_at.toISOString()) {
    await saveConversation(tx, patient, null);
    return message(`Your appointment with ${doctor.name} is already on ${slotLabel(destination)}.`);
  }
  const occupied = await reserved(tx, doctorId, day, source?.id);
  if (occupied.has(destination)) return offerSlots(tx, patient, draftForSlot, `${doctor.name} is already booked on ${slotLabel(destination)}.`, doctor, day, hhmm, source);
  return makeProposal(tx, patient, draftForSlot, draft.operation, doctorId, source, destination);
}

async function recordDecision(tx: Tx, patient: string, id: string, state: ProposalRow["state"], result: Message) {
  await tx`UPDATE proposals SET state = ${state}, result = ${tx.json(result)} WHERE id = ${id} AND patient = ${patient}`;
  await insertMessage(tx, patient, result);
  return result;
}

async function decide(tx: Tx, patient: string, id: string, accept: boolean) {
  const [row] = await tx<ProposalRow[]>`SELECT payload, state, result FROM proposals WHERE id = ${id} AND patient = ${patient}`;
  if (!row) throw new StaleTurn("This proposal is no longer available. Ask for a new one.");
  if (row.state !== "pending") {
    if (row.result) return row.result;
    throw new StaleTurn("This proposal was replaced. Use the latest confirmation card.");
  }
  const state = await getConversation(tx, patient);
  if (state.active_proposal !== id) throw new StaleTurn("Use the latest confirmation card.");
  if (!accept) {
    await saveConversation(tx, patient, null);
    return recordDecision(tx, patient, id, "dismissed", message("Okay, your appointments are unchanged."));
  }

  const change = row.payload;
  const target = change.newStart;
  const source = change.sourceId ? (await scopedAppointments(tx, patient)).find(a => a.id === change.sourceId) : undefined;
  if (change.sourceId && (!source || source.revision !== change.sourceRevision || source.status !== "BOOKED")) {
    await saveConversation(tx, patient, null);
    return recordDecision(tx, patient, id, "stale", message("This appointment changed after the proposal. Check My appointments and try again."));
  }

  const doctor = clinician(change.doctor);
  if (target && !scheduledSlots(doctor, dayOf(target), clinicToday()).includes(target)) {
    await saveConversation(tx, patient, null);
    return recordDecision(tx, patient, id, "stale", message("That time is outside the current clinic schedule. Ask for a new slot."));
  }

  const appointmentId = source?.id ?? randomUUID();
  try {
    await tx.savepoint(async sp => {
      if (change.operation === "book") {
        await sp`INSERT INTO appointments (id, patient, doctor, starts_at) VALUES (${appointmentId}, ${patient}, ${doctor.id}, ${target})`;
      } else if (change.operation === "reschedule") {
        await sp`UPDATE appointments SET starts_at = ${target}, revision = revision + 1 WHERE id = ${appointmentId} AND patient = ${patient}`;
      } else {
        await sp`UPDATE appointments SET status = 'CANCELLED', revision = revision + 1 WHERE id = ${appointmentId} AND patient = ${patient}`;
      }
      await sp`INSERT INTO appointment_history (id, appointment_id, patient, doctor, operation, old_start, new_start)
        VALUES (${randomUUID()}, ${appointmentId}, ${patient}, ${doctor.id}, ${change.operation}, ${change.oldStart}, ${target})`;
    });
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "23505" && target)) throw error;
    const replacement = await offerSlots(tx, patient, { ...state.draft, operation: change.operation, doctor: doctor.id },
      `${doctor.name} is already booked on ${slotLabel(target)}.`, doctor, dayOf(target), timeOf(target), source);
    return recordDecision(tx, patient, id, "stale", replacement);
  }
  await saveConversation(tx, patient, null);
  const action = change.operation === "book" ? "Booked" : change.operation === "reschedule" ? "Rescheduled" : "Cancelled";
  return recordDecision(tx, patient, id, "confirmed", message(`${action}. Your appointment with ${doctor.name} ${target ? "is set for " + slotLabel(target) : "on " + slotLabel(change.oldStart!) + " was cancelled"}.`, "success"));
}

export async function decideProposal(patient: string, proposal: string, accept: boolean) {
  await initialize();
  await db().begin(async tx => { await lockedEpoch(tx); await decide(tx, patient, proposal, accept); });
  return patientData(patient);
}

function mergeDraft(base: Draft | null, intent: Intent): Draft {
  if (!base || (intent.operation && intent.operation !== base.operation)) return { ...intent };
  const fields = Object.fromEntries(Object.entries(intent).filter(([, value]) => value !== undefined));
  return {
    ...base, ...fields, offers: undefined, desired: undefined,
    sourceId: intent.sourceDay && intent.sourceDay !== base.sourceDay ? undefined : base.sourceId,
    sameTime: intent.time ? false : intent.sameTime ?? base.sameTime
  };
}

export async function chatTurn(patient: string, input: Turn, progress: (text: string) => void) {
  await initialize();
  const snapshot = await db().begin("isolation level repeatable read read only", async tx => {
    const [clinic] = await tx<{ epoch: number }[]>`SELECT epoch FROM clinic_state WHERE id = 1`;
    return { epoch: clinic.epoch, state: await getConversation(tx, patient) };
  });

  const raw = "text" in input ? input.text : undefined;
  const choice = "choiceId" in input ? snapshot.state.draft?.offers?.find(item => item.id === input.choiceId) : undefined;
  if (!raw && !choice) throw new StaleTurn("That choice has expired. Use a choice in the latest reply.");
  const alert = raw && (emergency.test(raw)
    ? message("Call 1122 or go to the nearest emergency department now.", "emergency")
    : privateData.test(raw) ? message("I can only show appointments linked to your account. You can view them in My appointments.")
    : advice.test(raw) ? message("I can help you book a clinician. Please ask a clinician for medical advice.") : undefined);
  const agrees = !!raw && yes.test(raw);
  const declines = !!raw && no.test(raw);
  const local = raw ? parseIntent(raw, clinicToday(), !!snapshot.state.draft) : {};
  // Obvious follow-ups, decisions and urgent messages stay responsive during provider outages.
  const contextualFollowUp = snapshot.state.draft && !local.operation &&
    (local.doctor || local.sourceDay || local.targetDay || local.time || local.sameTime);
  const lookup = !!raw && !alert && !agrees && !declines && !contextualFollowUp;
  const parsedByAi = lookup ? await extractIntent(raw!, clinicToday(), snapshot.state.draft ?? undefined) : null;
  const intent = { ...parsedByAi, ...Object.fromEntries(Object.entries(local).filter(([, value]) => value !== undefined)) };
  let draft = choice ? { ...snapshot.state.draft, ...choice.patch, offers: undefined } : mergeDraft(snapshot.state.draft, intent);
  if (!choice && draft.time && !intent.targetDay && snapshot.state.draft?.offers && draft.doctor) {
    const slotTime = resolveTime(draft.time, draft.doctor);
    const matching = snapshot.state.draft.offers.filter(item => item.patch.desired && timeOf(item.patch.desired) === slotTime);
    if (matching.length === 1) draft = { ...draft, ...matching[0].patch };
  }

  const doctor = draft.doctor ? clinician(draft.doctor) : undefined;
  if (!alert && !agrees && !declines) {
    progress(draft.targetDay
      ? `Checking ${doctor ? doctor.name + "’s" : "clinic"} availability on ${dateLabel(draft.targetDay)}…`
      : "Checking your appointments and the clinic schedule…");
  }

  await db().begin(async tx => {
    const epoch = await lockedEpoch(tx);
    const state = await getConversation(tx, patient);
    if (epoch !== snapshot.epoch || state.revision !== snapshot.state.revision) throw new StaleTurn("The conversation changed. Refresh and send your request again.");
    await insertMessage(tx, patient, { id: randomUUID(), role: "user", text: raw ?? choice!.label });
    if (!alert && (agrees || declines)) {
      if (state.active_proposal) {
        await decide(tx, patient, state.active_proposal, agrees);
      } else if (declines) {
        await saveConversation(tx, patient, null);
        await insertMessage(tx, patient, message("Okay, your appointments are unchanged."));
      } else {
        await insertMessage(tx, patient, message("Choose a specific time first. I’ll show a confirmation before making any change."));
      }
      return;
    }
    await dismissPending(tx, patient, state.active_proposal);
    if (alert) await saveConversation(tx, patient, null);
    const reply = alert || await evaluate(tx, patient, draft);
    await insertMessage(tx, patient, lookup && !parsedByAi ? { ...reply, degraded: true } : reply);
  });
  return patientData(patient);
}
