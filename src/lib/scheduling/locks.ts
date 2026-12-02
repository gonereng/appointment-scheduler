import type { Interval } from "./types";

/**
 * Double-booking protection via deterministic row IDs.
 *
 * Every confirmed or held booking writes one `slot_locks` row per
 * LOCK_GRANULARITY_MIN block its blocked interval (with buffers) covers,
 * using the ID `${staffId}_${blockIndexBase36}`. Appwrite rejects a second
 * row with the same ID (409), so two customers racing for overlapping time
 * cannot both succeed. Locks for one booking are written inside an Appwrite
 * transaction so a partial conflict rolls back cleanly.
 *
 * Constraint this relies on: service duration and buffers are multiples of
 * LOCK_GRANULARITY_MIN, and slots start on that grid (enforced in
 * `src/lib/validation.ts`). Otherwise adjacent bookings could share a block
 * and be rejected as false conflicts.
 */
export const LOCK_GRANULARITY_MIN = 15;
const BLOCK_MS = LOCK_GRANULARITY_MIN * 60_000;

/** Appwrite IDs: max 36 chars, [a-zA-Z0-9._-], must not start with special char. */
const APPWRITE_ID = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/;

export function lockIdsFor(staffId: string, blocked: Interval): string[] {
  if (blocked.startMs % BLOCK_MS !== 0 || blocked.endMs % BLOCK_MS !== 0) {
    throw new Error(
      `Blocked interval must align to ${LOCK_GRANULARITY_MIN}-minute grid`,
    );
  }
  const ids: string[] = [];
  for (let t = blocked.startMs; t < blocked.endMs; t += BLOCK_MS) {
    const id = `${staffId}_${(t / BLOCK_MS).toString(36)}`;
    if (!APPWRITE_ID.test(id)) throw new Error(`Invalid lock id: ${id}`);
    ids.push(id);
  }
  return ids;
}
