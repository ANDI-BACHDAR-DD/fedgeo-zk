import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { supabaseForUser } from "./supabase/server";

export type User = { id: string; isDemo: boolean };

/** Checks the token's signature. Reading the session cookie alone would trust whatever the browser sent. */
export const currentUser = cache(async (): Promise<User | null> => {
  const { data } = await (await supabaseForUser()).auth.getClaims();
  if (!data) return null;
  const { sub, app_metadata: app } = data.claims as { sub: string; app_metadata?: Record<string, unknown> };
  return { id: sub, isDemo: app?.demo === true && app?.app === "fedgeo" };
});

/** The signed-in user. Every dashboard page starts here. */
export async function requireUser(next: string): Promise<User> {
  const user = await currentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user;
}
