import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { db, initialize, passwordDigest } from "./db";
import type { Account } from "./types";

export const sessionCookie = "shifacare_session";
export const ttl = 60 * 60 * 12;

const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export async function login(email: string, password: string) {
  await initialize();
  const [row] = await db()<Array<Account & { salt: string; pass_hash: string }>>`
    SELECT id, name, email, role, salt, pass_hash FROM accounts WHERE email = ${email.trim().toLowerCase()}
  `;
  const provided = Buffer.from(passwordDigest(password, row?.salt ?? "fixed-demo-salt"), "hex");
  const expected = Buffer.from(row?.pass_hash ?? "00".repeat(64), "hex");
  if (!timingSafeEqual(provided, expected) || !row) return null;
  const token = randomBytes(32).toString("base64url");
  await db()`INSERT INTO sessions (digest, account_id, expires_at) VALUES (
    ${digest(token)}, ${row.id}, now() + interval '12 hours')
  `;
  return { token, account: { id: row.id, name: row.name, email: row.email, role: row.role } };
}

export async function currentAccount(token?: string) {
  if (!token || !/^[\w-]{43}$/.test(token)) return null;
  await initialize();
  const [account] = await db()<Account[]>`
    SELECT a.id, a.name, a.email, a.role FROM sessions s JOIN accounts a ON a.id = s.account_id
    WHERE s.digest = ${digest(token)} AND s.expires_at > now()
  `;
  return account ?? null;
}

export async function logout(token?: string) {
  if (token) {
    await initialize();
    await db()`DELETE FROM sessions WHERE digest = ${digest(token)}`;
  }
}
