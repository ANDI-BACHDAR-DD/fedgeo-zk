import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import postgres from "postgres";
import { asUser, type Actor } from "@/lib/db/client";
import type { Lab } from "@/lib/lab-types";

/** Superuser connection, for what Supabase Auth or a person at the console would do. */
export const admin = postgres(process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/fedgeo_test", { max: 4, onnotice: () => {} });

/** Calls the lab function the way the Data API does. */
export const openLab = async (actor: Actor, code: string) => (await asUser(actor, (tx) => tx.execute<{ lab: Lab | null }>(sql`select public.fedgeo_lab(${code}) as lab`)))[0]!.lab;

/** A new auth user, then what the app does on their first visit. */
export async function signUp({ demo = false } = {}) {
  const id = randomUUID();
  await admin`insert into auth.users (id, email, raw_app_meta_data) values (${id}, ${`${id}@example.com`}, ${admin.json(demo ? { demo: true, app: "fedgeo" } : {})})`;
  await openLab(demo ? { id, session: "first" } : id, "ZRH");
  return id;
}

/** The PostgreSQL error code a promise fails with, whether or not Drizzle wrapped the original error. */
export async function failsWith(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    const e = error as { code?: string; cause?: { code?: string } };
    return e.cause?.code ?? e.code ?? "unknown";
  }
  return undefined;
}
/** Not allowed: either the right is missing, or a row-level security policy refused the row. */
export const DENIED = "42501";
/** A check constraint. */
export const CHECK = "23514";
