# ShifaCare AI Clinic Booking Assistant

The Student Challenge Pack is the source of truth. Preserve the judge’s exact credentials, fixtures, clock, and reset behavior. Prioritize a complete booking flow in the deployed app before expanding scope.

## Start here

- Next.js App Router, TypeScript, React, Lucide, and CSS. Use the existing design tokens and components.
- PostgreSQL on Neon is the production data store. Use `postgres` with the pooled connection string and parameterized SQL.
- Use Gemini 3.5 Flash-Lite through Google’s Gemini API for structured scheduling intent. Keep `GOOGLE_GENERATIVE_AI_API_KEY`, `GEMINI_MODEL`, `DATABASE_URL`, and `CLINIC_TODAY` on the server. Commit only `.env.example` with placeholders. Use fictional patient data.
- Run `npm ci`, `npm run typecheck`, `npm test`, and `npm run build`. Run `npm run dev` with a dedicated disposable database for local testing. The first database-backed request creates the demo schema and fixtures atomically.
- Keep the public GitHub repository and Vercel production project linked. Confirm the public production URL opens in incognito without hosting authentication.

## Fixed demo data

Use Tuesday 15 December 2026 at 09:00 in Asia/Karachi through the single clinic-clock setting. Use clinic time for all date interpretation. Store timestamps as PostgreSQL timestamptz. Changing the clock alone keeps the published seed dates fixed.

| Clinician | Specialty | Working hours |
| --- | --- | --- |
| Dr. Nadia Rehman | General Physician | Mon–Fri 10:00–13:00 |
| Dr. Kashif Mir | Dentist | Mon, Wed, Fri 15:00–18:00 |
| Dr. Amna Farooq | Paediatrician | Tue, Thu 11:00–14:00 |

The clinic closes on weekends. Slots last 30 minutes and the final start is half an hour before closing. Reject past and off-grid starts. Interpret tomorrow/kal as Wed 16 Dec, the day after tomorrow/parson as Thu 17 Dec, Friday as Fri 18 Dec, Saturday as Sat 19 Dec, next Monday as Mon 21 Dec, and next Tuesday as Tue 22 Dec.

All accounts use `Demo123!`. Login is email and password with no extra account setup. Passwords in PostgreSQL are salted hashes. The public demo credentials below are challenge fixtures.

| Email | Role | Initial appointment |
| --- | --- | --- |
| reception@shifacare.example | Reception | All appointments |
| bilal@shifacare.example | Bilal Hassan | Nadia, Thu 17 Dec 2026 at 11:00 |
| usama@shifacare.example | Usama Tariq | Kashif, Wed 16 Dec 2026 at 16:00 |
| rabia@shifacare.example | Rabia Anwar | Amna, Thu 17 Dec 2026 at 11:00, for her child |
| hira@shifacare.example | Hira Siddiqui | Empty |

## Booking invariants

- Authenticate with the session cookie. Take the patient ID from the session and scope every appointment, message, proposal and action to that patient. Reception can read every appointment and change. Only reception can reset demo data.
- Gemini returns a validated intent. Scheduling code resolves date phrases, selects a patient-owned source appointment, checks actual database availability, and formats the response. Ask when details are missing or the source appointment is ambiguous. Keep English and Roman Urdu scheduling available through local parsing when Gemini is unavailable.
- Confirmation cards show the doctor and full dates, and both the old and new times for reschedules. A choice or time selection creates a proposal. Only an explicit confirmation of the active proposal applies it. A decline or Cancel on the card dismisses the proposal. “Cancel my appointment” instead creates a cancellation proposal.
- Revalidate clinic hours, availability, ownership, source revision, and proposal state at confirmation. Enforce one booked row per doctor and start with a partial unique index. Write the change and its history row together. Preserve the original booking on a failed move. Return the recorded result on retries.
- On conflict, offer up to three database-backed options, nearest on the requested day first, then the next working day with availability. Keep other patients’ identities private.
- Reset in one transaction. Clear appointments, chats, proposals, and history. Restore exactly the three fixtures. Use the clinic-state epoch and conversation revisions to reject stale chat requests.
- Honor the challenge’s emergency case by telling users to call 1122 or go to the nearest emergency department now and withholding a booking proposal. Keep replies within appointment scheduling.

## UI and judging checklist

Use a calm green and white visual system, readable typography, keyboard-visible focus, responsive layout, restrained transitions, and reduced-motion support. The patient view keeps chat and appointments available during the same workflow. The reception view shows patient, doctor, date, time, and status with doctor/date filters. Progress must remain visible during interpretation and availability checks. After confirmation, update the views from persisted data.

Verify all 100 points and both 5-point bonuses:

1. Sign in with each exact account, validate seeds and clinic date, and run the reception reset (10).
2. Move Bilal’s Thursday slot to Friday at the same time using natural language. See progress and full dates (15 + 10).
3. Check My appointments before confirming. Cancel or reply “No, leave it” and verify no change. Repeat and confirm (15).
4. Sign in as reception. Verify the new slot, the released old slot, and the audit entry (15 + 5 bonus).
5. Ask for the new Friday slot as Hira. Verify the conflict, real alternatives, selection, and confirmation. Race two distinct accounts for one slot and verify one succeeds (20).
6. Check weekend closure, doctor off days, emergency response, and patient privacy (5).
7. Check layout, feedback, and interaction on mobile and desktop (10).
8. Repeat the move with “parson busy hoon, Friday kar do” (5 bonus).

## Submission

Submit a public Vercel production link, a public GitHub link with setup and known limitations, and a Google Drive demo video of no more than three minutes set to Anyone with the link, Viewer. Show login, reschedule and explicit confirmation, reception, and the conflict flow. Check all links in incognito and the app on mobile data. Put a `SUBMISSION` text file or Google Doc in the organizer’s `TeamID - TeamName` folder with team ID, name, university, members, and the three links. Complete submission and deployment before the deadline.
