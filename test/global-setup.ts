import { migrateDatabase } from "../scripts/migrate";

// Brings inbox_test up to the latest schema once per run.
export default async function setup() {
  const url = process.env.DATABASE_URL!;
  if (!new URL(url).pathname.endsWith("_test")) {
    throw new Error("Tests must run against a *_test database");
  }
  await migrateDatabase(url);
}
