import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { currentAccount, login, logout, sessionCookie, ttl } from "../../../lib/auth";
import { chatTurn, decideProposal, patientData, receptionData, resetDemo, StaleTurn } from "../../../lib/booking";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

type Context = { params: Promise<{ action: string }> };
const noCache = { "Cache-Control": "no-store" };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: noCache });
const fail = (error: string, status: number) => json({ error }, status);

function secure(request: NextRequest) {
  return request.nextUrl.protocol === "https:" || process.env.VERCEL === "1";
}

function showError(error: unknown) {
  if (error instanceof StaleTurn) return { text: error.message, status: 409 };
  if (error instanceof z.ZodError || error instanceof SyntaxError) return { text: "Check the request and try again.", status: 400 };
  console.error("Clinic request failed", error instanceof Error ? error.name : "UnknownError");
  return { text: "The clinic service is temporarily unavailable. Please try again.", status: 503 };
}

export async function GET(request: NextRequest, context: Context) {
  try {
    const { action } = await context.params;
    const account = await currentAccount(request.cookies.get(sessionCookie)?.value);
    if (!account) return fail("Sign in to continue.", 401);
    if (action === "patient" && account.role === "patient") return json(await patientData(account.id));
    if (action === "reception" && account.role === "reception") return json(await receptionData());
    return fail("This view is unavailable for your account.", 403);
  } catch (error) {
    const problem = showError(error);
    return fail(problem.text, problem.status);
  }
}

const credentials = z.object({ email: z.email().max(150), password: z.string().min(1).max(100) });
const turn = z.union([z.object({ text: z.string().trim().min(1).max(600) }).strict(), z.object({ choiceId: z.uuid() }).strict()]);
const decision = z.object({ id: z.uuid(), accept: z.boolean() }).strict();

export async function POST(request: NextRequest, context: Context) {
  // The frontend sends same-origin JSON. Reject cross-origin form and fetch mutations.
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).host !== request.nextUrl.host || !request.headers.get("content-type")?.startsWith("application/json")) {
    return fail("This request must come from the clinic app.", 403);
  }
  try {
    const { action } = await context.params;
    const token = request.cookies.get(sessionCookie)?.value;
    if (action === "login") {
      const input = credentials.parse(await request.json());
      const signedIn = await login(input.email, input.password);
      if (!signedIn) return fail("Email or password is incorrect.", 401);
      if (token) await logout(token);
      const response = json({ account: signedIn.account });
      response.cookies.set(sessionCookie, signedIn.token, {
        httpOnly: true, sameSite: "lax", secure: secure(request), path: "/", maxAge: ttl
      });
      return response;
    }
    if (action === "logout") {
      await logout(token);
      const response = json({ success: true });
      response.cookies.set(sessionCookie, "", {
        httpOnly: true, sameSite: "lax", secure: secure(request), path: "/", maxAge: 0
      });
      return response;
    }
    const account = await currentAccount(token);
    if (!account) return fail("Sign in to continue.", 401);
    if (action === "reset" && account.role === "reception") {
      await resetDemo();
      return json(await receptionData());
    }
    if (account.role !== "patient") return fail("This action is unavailable for your account.", 403);
    if (action === "proposal") {
      const input = decision.parse(await request.json());
      return json(await decideProposal(account.id, input.id, input.accept));
    }
    if (action !== "chat") return fail("This action is unavailable for your account.", 403);
    const input = turn.parse(await request.json());
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const emit = (event: object) => controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        try {
          emit({ progress: "Reading your request…" });
          emit({ data: await chatTurn(account.id, input, progress => emit({ progress })) });
        } catch (error) {
          emit({ error: showError(error).text });
        } finally {
          controller.close();
        }
      }
    });
    return new Response(stream, { headers: { ...noCache, "Content-Type": "application/x-ndjson; charset=utf-8", "X-Accel-Buffering": "no" } });
  } catch (error) {
    const problem = showError(error);
    return fail(problem.text, problem.status);
  }
}
