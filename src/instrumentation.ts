export async function register() {
  // Next.js calls register() in both the Node.js and Edge runtimes. Middleware
  // runs on the Edge, where server-only values such as Netlify Database's
  // NETLIFY_DB_URL are not available, so only validate the full environment
  // in the Node.js runtime that actually talks to the database.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { assertEnv } = await import("@/lib/env");
  assertEnv();
}
