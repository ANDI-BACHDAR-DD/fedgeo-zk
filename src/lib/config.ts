/**
 * Everything here is public by design. The publishable key only says which Supabase project is meant: what a request may do is
 * decided by row-level security and the token of whoever is signed in. So a deployment needs no secrets, and a fork only has to
 * change these values, here or in the environment.
 */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://ywojpufvrxmfdfaxdkmv.supabase.co";
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "sb_publishable_91a6DmSGVBh9TEBuSlDwgg_U1hDp1WA";

/** The shared account behind the demo button. Whoever signs in with it can only read the benchmarks and what they saved themselves. */
export const DEMO = { email: "demo@fedgeo.zk", password: "open-to-everyone" } as const;

/** Never built from the Host header: an attacker could point emailed links at their own site. */
export function appUrl(path = ""): string {
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const base = process.env.APP_URL || (vercel ? `https://${vercel}` : "http://localhost:3000");
  return base.replace(/\/$/, "") + path;
}
