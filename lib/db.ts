import postgres from "postgres";
import { randomBytes, scryptSync } from "node:crypto";
import { demoAccounts, demoAppointments } from "./fixtures";

type Sql = ReturnType<typeof postgres>;
export type Tx = postgres.TransactionSql;
let client: Sql | undefined;
let ready: Promise<void> | undefined;

export function db(): Sql {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is required");
    client = postgres(url, { max: 3, prepare: false, connect_timeout: 8, idle_timeout: 20, onnotice: () => {} });
  }
  return client;
}

export const passwordDigest = (password: string, salt: string) => scryptSync(password, salt, 64).toString("hex");

export async function seedAppointments(tx: Tx) {
  for (const seed of demoAppointments) {
    await tx`INSERT INTO appointments (id, patient, doctor, starts_at, reason)
      VALUES (${"seed-" + seed.patient}, ${seed.patient}, ${seed.doctor}, ${seed.start}, ${"reason" in seed ? seed.reason : null})`;
  }
}

export function initialize() {
  if (ready) return ready;
  ready = db().begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(15012026)`;
    await tx`
      CREATE TABLE IF NOT EXISTS clinic_state (id integer PRIMARY KEY CHECK (id = 1), epoch integer NOT NULL DEFAULT 1)
    `;
    await tx`
      CREATE TABLE IF NOT EXISTS accounts (
        id text PRIMARY KEY, name text NOT NULL, email text UNIQUE NOT NULL,
        role text NOT NULL CHECK (role IN ('patient','reception')), salt text NOT NULL, pass_hash text NOT NULL
      )
    `;
    await tx`
      CREATE TABLE IF NOT EXISTS sessions (
        digest text PRIMARY KEY, account_id text REFERENCES accounts(id) ON DELETE CASCADE,
        expires_at timestamptz NOT NULL
      )
    `;
    await tx`
      CREATE TABLE IF NOT EXISTS appointments (
        id text PRIMARY KEY, patient text NOT NULL REFERENCES accounts(id),
        doctor text NOT NULL CHECK (doctor IN ('nadia','kashif','amna')),
        starts_at timestamptz NOT NULL, status text NOT NULL DEFAULT 'BOOKED' CHECK (status IN ('BOOKED','CANCELLED')),
        reason text, revision integer NOT NULL DEFAULT 0
      )
    `;
    await tx`CREATE UNIQUE INDEX IF NOT EXISTS one_booked_slot ON appointments (doctor, starts_at) WHERE status = 'BOOKED'`;
    await tx`
      CREATE TABLE IF NOT EXISTS appointment_history (
        id text PRIMARY KEY, appointment_id text NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
        patient text NOT NULL REFERENCES accounts(id), doctor text NOT NULL, operation text NOT NULL,
        old_start timestamptz, new_start timestamptz, changed_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await tx`
      CREATE TABLE IF NOT EXISTS conversation (
        patient text PRIMARY KEY REFERENCES accounts(id),
        revision integer NOT NULL DEFAULT 0, draft jsonb, active_proposal text
      )
    `;
    await tx`
      CREATE TABLE IF NOT EXISTS proposals (
        id text PRIMARY KEY, patient text NOT NULL REFERENCES accounts(id), payload jsonb NOT NULL,
        state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','confirmed','dismissed','stale')),
        result jsonb
      )
    `;
    await tx`
      CREATE TABLE IF NOT EXISTS messages (
        seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        patient text NOT NULL REFERENCES accounts(id), payload jsonb NOT NULL
      )
    `;
    const seeded = await tx`SELECT id FROM clinic_state WHERE id = 1`;
    if (seeded.length) return;
    for (const account of demoAccounts) {
      const salt = randomBytes(16).toString("hex");
      const email = account.id + "@shifacare.example";
      await tx`INSERT INTO accounts (id, name, email, role, salt, pass_hash)
        VALUES (${account.id}, ${account.name}, ${email}, ${account.role}, ${salt}, ${passwordDigest("Demo123!", salt)})`;
    }
    await seedAppointments(tx);
    await tx`INSERT INTO clinic_state (id) VALUES (1)`;
  }).catch(error => { ready = undefined; throw error; });
  return ready;
}
