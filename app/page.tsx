import { cookies } from "next/headers";
import { currentAccount, sessionCookie } from "../lib/auth";
import ClinicApp from "./ui/clinic-app";

export const dynamic = "force-dynamic";

export default async function Home() {
  const jar = await cookies();
  let account = null;
  try { account = await currentAccount(jar.get(sessionCookie)?.value); }
  catch { console.warn("Could not restore clinic session"); }
  return <ClinicApp initialAccount={account} />;
}
