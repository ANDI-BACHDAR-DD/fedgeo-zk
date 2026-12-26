import { sql } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

// A direct connection as the owner of the database. Only the seeder and the tests use it: the app itself goes through
// Supabase's Data API and never sees a database password.
type Database = PostgresJsDatabase<typeof schema> & { $client: postgres.Sql };
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
let connection: Database | undefined;

export function db(): Database {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return (connection ??= drizzle(postgres(url, { prepare: false, max: 5, onnotice: () => {} }), { schema }));
}
export const asOwner = <T>(work: (tx: Tx) => Promise<T>) => db().transaction(work);

/** The claims Supabase puts into a token. A session is set for visitors of the shared demo account. */
export type Actor = string | { id: string; session: string };
export const claimsOf = (actor: Actor) =>
  typeof actor === "string" ? { sub: actor, email: `${actor}@example.com` } : { sub: actor.id, email: "demo@fedgeo.zk", session_id: actor.session, app_metadata: { app: "fedgeo", demo: true } };

/** Works the way the Data API does for a signed-in person: in the role "authenticated", with their claims. */
export const asUser = <T>(actor: Actor, work: (tx: Tx) => Promise<T>) =>
  db().transaction(async (tx) => {
    await tx.execute(sql`select set_config('request.jwt.claims', ${JSON.stringify(claimsOf(actor))}, true)`);
    await tx.execute(sql`set local role authenticated`);
    return work(tx);
  });
