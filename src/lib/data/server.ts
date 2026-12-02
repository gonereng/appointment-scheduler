import "server-only";
import { connection } from "next/server";
import { getDeps } from "./index";

/**
 * Use in Server Components. `connection()` tells Next (cacheComponents) that
 * this data is per-request, so the in-memory mock isn't frozen into a static
 * prerender. Call inside a <Suspense> boundary.
 */
export async function loadDeps() {
  await connection();
  return getDeps();
}
