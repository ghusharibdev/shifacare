import type { DoctorId } from "./clinic";

export type Account = { id: string; name: string; email: string; role: "patient" | "reception" };
export type Operation = "book" | "reschedule" | "cancel";
export type Appointment = { id: string; patient: string; doctor: DoctorId; start: string; status: "BOOKED" | "CANCELLED" };
export type History = {
  id: string; operation: Operation; patient: string; doctor: DoctorId;
  oldStart: string | null; newStart: string | null; at: string;
};
export type Slot = { doctor: DoctorId; start: string };
export type Proposal = {
  id: string; operation: Operation; doctor: DoctorId;
  oldStart: string | null; newStart: string | null;
};
export type Choice = { id: string; label: string };
export type Message = {
  id: string; role: "user" | "assistant"; text: string;
  kind?: "choices" | "proposal" | "success" | "emergency" | "info";
  choices?: Choice[]; proposal?: Proposal;
  proposalState?: "pending" | "confirmed" | "dismissed" | "stale";
  degraded?: boolean;
};
export type PatientData = { today: string; appointments: Appointment[]; messages: Message[] };
export type ReceptionData = { today: string; appointments: Appointment[]; history: History[] };
