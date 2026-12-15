# ShifaCare

ShifaCare is an AI scheduling assistant and reception desk for the fictional ShifaCare Family Clinic in Islamabad. Patients can book, move, or cancel appointments using English or Roman Urdu. Reception can see all bookings, filter by clinician and date, view confirmed changes, and reset the demo.

**Team** · Ghusharib Najam (FA23-BCS-054). Add the organizer-assigned team name and remaining members before submission.

**Stack** · Next.js, TypeScript, React, Lucide, CSS, PostgreSQL on Neon, Gemini, and Vercel.

**Live app** · [ShifaCare on Vercel](https://shifacare-rho.vercel.app)

**Demo video** · [Watch the screen recording](https://drive.google.com/file/d/1aYl_n0z0qSzpSxuL2rteNwN_qoO7s3I2/view?usp=drive_link)

## Run locally

1. Use Node.js 24 and a dedicated, empty PostgreSQL database.
2. Clone the repository, install dependencies, and create the local environment file.

   ```bash
   git clone https://github.com/ghusharibdev/shifacare.git
   cd shifacare
   npm ci
   cp .env.example .env.local
   ```

3. Set `DATABASE_URL` to your pooled PostgreSQL connection. Set `GOOGLE_GENERATIVE_AI_API_KEY` for Gemini and optionally override `GEMINI_MODEL` (default `gemini-3.5-flash-lite`).
4. Run `npm run dev` and open `http://localhost:3000`. The first sign-in initializes the database and demo fixtures.
5. Run `npm run typecheck`, `npm test`, and `npm run build`.

Set `CLINIC_TODAY` to change the default demo date of 15 December 2026. The simulated clinic clock starts at 09:00 Pakistan time. The official seed appointment dates are fixed.

## Demo logins

All five accounts use the exact password `Demo123!`.

| Email | Account |
| --- | --- |
| reception@shifacare.example | Reception |
| bilal@shifacare.example | Bilal Hassan |
| usama@shifacare.example | Usama Tariq |
| rabia@shifacare.example | Rabia Anwar |
| hira@shifacare.example | Hira Siddiqui |

## Demo walkthrough

1. Sign in as reception and reset demo data.
2. Sign in as Bilal and send “I’m busy the day after tomorrow. Move my appointment to Friday, same time.” Verify the old date in My appointments before clicking Confirm.
3. Sign in as reception and verify the new date and change history.
4. Sign in as Hira and request “Book Dr. Nadia on Friday at 11.” Pick an alternative and confirm it.

## Deployment and limits

Set the environment variables in Vercel, link this repository’s `main` branch, and use the public production domain. The live app uses the production Neon branch. The Gemini-free fallback handles common scheduling phrases and guided slot choices. The app uses shared demo accounts and synthetic data for judging, with no patient registration, doctor portal, or clinical record system.

