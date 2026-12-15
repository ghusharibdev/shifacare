"use client";
import { ArrowRight, CalendarDays, Cross, Eye, EyeOff, HeartPulse, LogOut, MapPin, Plus, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Account, PatientData, ReceptionData } from "../../lib/types";
import Patient from "./chat";
import Reception from "./reception";

async function readJson<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => ({ error: "The clinic service could not be reached. Try again." }));
  if (!response.ok) throw new Error(body.error);
  return body;
}
const post = (action: string, payload: object = {}) => fetch("/api/" + action, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), cache: "no-store"
});

function Brand({ light = false }: { light?: boolean }) {
  return <div className={"brand" + (light ? " light" : "")}><span className="brand-mark"><Cross size={20} strokeWidth={2.6} /></span><span>ShifaCare<small>FAMILY CLINIC</small></span></div>;
}

function SignIn({ onSignIn, waiting, error }: { onSignIn: (email: string, password: string) => void; waiting: boolean; error: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  return <main className="login-layout">
    <section className="login-brand-panel">
      <Brand light />
      <div className="login-visual" aria-hidden="true">
        <div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="orbit orbit-three" />
        <div className="visual-core"><HeartPulse size={55} strokeWidth={1.5} /></div>
        <div className="visual-icon visual-calendar"><CalendarDays size={27} /></div>
        <div className="visual-icon visual-shield"><ShieldCheck size={25} /></div>
        <div className="visual-icon visual-plus"><Plus size={18} /></div>
      </div>
      <div className="login-brand-copy"><h1>Clinic visits,<br />made simple.</h1><p>Book or move an appointment in a conversation.</p></div>
      <div className="login-location"><MapPin size={15} /> Islamabad, Pakistan</div>
    </section>
    <section className="login-form-panel">
      <div className="mobile-brand"><Brand /></div>
      <form className="login-form" onSubmit={event => { event.preventDefault(); onSignIn(email, password); }}>
        <div className="login-form-mark"><Cross size={22} /></div>
        <h2>Sign in</h2><p>Use your clinic account to get started.</p>
        <label htmlFor="email">Email address</label>
        <input type="email" maxLength={150} id="email" name="email" placeholder="you@shifacare.example" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} />
        <label htmlFor="password">Password</label>
        <div className="password-field"><input type={visible ? "text" : "password"} maxLength={100} id="password" name="password" placeholder="Enter password"
          autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} />
          <button type="button" className="icon-button" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button>
        </div>
        {error && <p className="login-error" role="alert">{error}</p>}
        <button className="button primary sign-in" type="submit" disabled={waiting}>{waiting ? "Signing in…" : "Sign in"}<ArrowRight size={18} /></button>
        <div className="demo-access"><span>JUDGING ACCOUNTS</span><div>{[["Bilal", "bilal"], ["Hira", "hira"], ["Reception", "reception"], ["Usama", "usama"], ["Rabia", "rabia"]].map(([name, id]) =>
          <button type="button" key={id} onClick={() => { setEmail(id + "@shifacare.example"); setPassword("Demo123!"); }}>{name}</button>
        )}</div></div>
      </form>
    </section>
  </main>;
}

export default function ClinicApp({ initialAccount }: { initialAccount: Account | null }) {
  const [account, setAccount] = useState(initialAccount);
  const [patient, setPatient] = useState<PatientData>();
  const [reception, setReception] = useState<ReceptionData>();
  const [waiting, setWaiting] = useState("");
  const [optimistic, setOptimistic] = useState("");
  const [error, setError] = useState("");
  const active = useRef(false);

  const refresh = useCallback(async () => {
    if (!account || active.current) return;
    active.current = true;
    setError("");
    try {
      const response = await fetch("/api/" + account.role, { cache: "no-store" });
      if (response.status === 401) { setAccount(null); return; }
      if (account.role === "patient") setPatient(await readJson<PatientData>(response));
      else setReception(await readJson<ReceptionData>(response));
    } catch (problem) { setError((problem as Error).message); }
    finally { active.current = false; }
  }, [account]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function operate(progress: string, action: () => Promise<void>) {
    if (active.current) return false;
    active.current = true;
    setWaiting(progress);
    setError("");
    try { await action(); return true; }
    catch (problem) { setError((problem as Error).message); return false; }
    finally { setWaiting(""); setOptimistic(""); active.current = false; }
  }

  async function chat(payload: { text: string } | { choiceId: string }) {
    await operate("Reading your request…", async () => {
      if ("text" in payload) setOptimistic(payload.text);
      const response = await post("chat", payload);
      if (!response.ok) await readJson(response);
      const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();
      if (!reader) throw new Error("The assistant connection ended. Try again.");
      let buffer = "";
      let complete = false;
      while (true) {
        const read = await reader.read();
        if (read.done) break;
        buffer += read.value;
        const rows = buffer.split("\n");
        buffer = rows.pop() ?? "";
        for (const line of rows) {
          if (!line) continue;
          const event = JSON.parse(line) as { progress?: string; error?: string; data?: PatientData };
          if (event.error) throw new Error(event.error);
          if (event.progress) setWaiting(event.progress);
          if (event.data) { setPatient(event.data); setOptimistic(""); setWaiting(""); complete = true; }
        }
      }
      if (!complete) throw new Error("The assistant connection ended. Refresh to see your latest conversation.");
    });
  }

  if (!account) return <SignIn waiting={!!waiting} error={error} onSignIn={(email, password) => void operate("Signing in…", async () => {
    const body = await readJson<{ account: Account }>(await post("login", { email, password }));
    setPatient(undefined); setReception(undefined); setAccount(body.account);
  })} />;

  const initials = account.name.split(" ").map(part => part[0]).slice(0, 2).join("");
  return <>
    <header className="site-header"><div className="site-header-inner"><Brand /><div className="account-menu">
      <div className="account-avatar">{initials}</div><div className="account-name"><strong>{account.name}</strong><small>{account.role === "patient" ? "Patient" : "Clinic staff"}</small></div>
      <button className="icon-button logout" aria-label="Sign out" title="Sign out" disabled={!!waiting} onClick={() => void operate("Signing out…", async () => {
        await readJson(await post("logout")); setAccount(null); setPatient(undefined); setReception(undefined);
      })}><LogOut size={18} /></button>
    </div></div></header>
    {account.role === "patient" ? <Patient account={account} data={patient} waiting={waiting} error={error} optimistic={optimistic}
      refresh={() => void refresh()} send={text => void chat({ text })} choose={choiceId => void chat({ choiceId })} decide={(id, accept) => void operate(accept ? "Confirming your appointment…" : "Dismissing the proposal…", async () => {
        setPatient(await readJson<PatientData>(await post("proposal", { id, accept })));
      })} />
      : <Reception data={reception} error={error} waiting={waiting} refresh={refresh} reset={() => operate("Resetting…", async () => {
        setReception(await readJson<ReceptionData>(await post("reset")));
      })} />}
  </>;
}
