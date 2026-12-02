import { randomUUID } from "node:crypto";
import { NotFoundError, SlotTakenError, type Repo } from "./repo";
import type {
  AvailabilityExceptionRow,
  AvailabilityRuleRow,
  Booking,
  BookingSeries,
  Business,
  Service,
  Staff,
} from "./types";

/** Appwrite-like 20-char hex IDs so lock IDs stay within 36 chars. */
export function newId(): string {
  return randomUUID().replace(/-/g, "").slice(0, 20);
}

const clone = <T>(v: T): T => structuredClone(v);

interface Tables {
  businesses: Map<string, Business>;
  services: Map<string, Service>;
  staff: Map<string, Staff>;
  rules: Map<string, AvailabilityRuleRow>;
  exceptions: Map<string, AvailabilityExceptionRow>;
  series: Map<string, BookingSeries>;
  bookings: Map<string, Booking>;
  /** lockId -> bookingId */
  locks: Map<string, string>;
}

/**
 * In-memory implementation of Repo with the same semantics we rely on from
 * Appwrite (notably: duplicate lock IDs are rejected atomically). Data lives
 * only for the lifetime of the server process.
 */
export class MockRepo implements Repo {
  private t: Tables = {
    businesses: new Map(),
    services: new Map(),
    staff: new Map(),
    rules: new Map(),
    exceptions: new Map(),
    series: new Map(),
    bookings: new Map(),
    locks: new Map(),
  };

  private patch<T extends { id: string }>(
    table: Map<string, T>,
    what: string,
    id: string,
    patch: Partial<T>,
  ): T {
    const row = table.get(id);
    if (!row) throw new NotFoundError(what);
    const next = { ...row, ...clone(patch), id };
    table.set(id, next);
    return clone(next);
  }

  // Businesses
  async getBusinessBySlug(slug: string) {
    const b = [...this.t.businesses.values()].find((x) => x.slug === slug);
    return b ? clone(b) : null;
  }
  async getBusiness(id: string) {
    const b = this.t.businesses.get(id);
    return b ? clone(b) : null;
  }
  async getBusinessByOwner(ownerId: string) {
    const b = [...this.t.businesses.values()].find((x) => x.ownerId === ownerId);
    return b ? clone(b) : null;
  }
  async createBusiness(data: Omit<Business, "id">) {
    const row = { ...clone(data), id: newId() };
    this.t.businesses.set(row.id, row);
    return clone(row);
  }
  async updateBusiness(id: string, patch: Partial<Business>) {
    if (patch.slug) {
      const clash = [...this.t.businesses.values()].find(
        (b) => b.slug === patch.slug && b.id !== id,
      );
      if (clash) throw new Error("That URL is already taken");
    }
    return this.patch(this.t.businesses, "Business", id, patch);
  }

  // Services
  async listServices(businessId: string) {
    return [...this.t.services.values()]
      .filter((s) => s.businessId === businessId)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
      .map(clone);
  }
  async getService(id: string) {
    const s = this.t.services.get(id);
    return s ? clone(s) : null;
  }
  async createService(data: Omit<Service, "id">) {
    const row = { ...clone(data), id: newId() };
    this.t.services.set(row.id, row);
    return clone(row);
  }
  async updateService(id: string, patch: Partial<Service>) {
    return this.patch(this.t.services, "Service", id, patch);
  }
  async deleteService(id: string) {
    this.t.services.delete(id);
    for (const s of this.t.staff.values()) {
      s.serviceIds = s.serviceIds.filter((x) => x !== id);
    }
  }

  // Staff
  async listStaff(businessId: string) {
    return [...this.t.staff.values()]
      .filter((s) => s.businessId === businessId)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(clone);
  }
  async getStaff(id: string) {
    const s = this.t.staff.get(id);
    return s ? clone(s) : null;
  }
  async createStaff(data: Omit<Staff, "id">) {
    const row = { ...clone(data), id: newId() };
    this.t.staff.set(row.id, row);
    return clone(row);
  }
  async updateStaff(id: string, patch: Partial<Staff>) {
    return this.patch(this.t.staff, "Staff", id, patch);
  }
  async deleteStaff(id: string) {
    this.t.staff.delete(id);
    for (const [k, r] of this.t.rules) if (r.staffId === id) this.t.rules.delete(k);
    for (const [k, e] of this.t.exceptions) if (e.staffId === id) this.t.exceptions.delete(k);
  }

  // Availability
  async listRules(staffId: string) {
    return [...this.t.rules.values()]
      .filter((r) => r.staffId === staffId)
      .sort((a, b) => a.weekday - b.weekday || a.startMin - b.startMin)
      .map(clone);
  }
  async replaceRules(staffId: string, rules: Omit<AvailabilityRuleRow, "id" | "staffId">[]) {
    for (const [k, r] of this.t.rules) if (r.staffId === staffId) this.t.rules.delete(k);
    for (const r of rules) {
      const id = newId();
      this.t.rules.set(id, { ...r, id, staffId });
    }
  }
  async listExceptions(staffId: string) {
    return [...this.t.exceptions.values()]
      .filter((e) => e.staffId === staffId)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(clone);
  }
  async upsertException(data: Omit<AvailabilityExceptionRow, "id">) {
    const existing = [...this.t.exceptions.values()].find(
      (e) => e.staffId === data.staffId && e.date === data.date,
    );
    const row = { ...clone(data), id: existing?.id ?? newId() };
    this.t.exceptions.set(row.id, row);
    return clone(row);
  }
  async deleteException(id: string) {
    this.t.exceptions.delete(id);
  }

  // Series
  async createSeries(data: Omit<BookingSeries, "id">) {
    const row = { ...clone(data), id: newId() };
    this.t.series.set(row.id, row);
    return clone(row);
  }
  async getSeries(id: string) {
    const s = this.t.series.get(id);
    return s ? clone(s) : null;
  }
  async updateSeries(id: string, patch: Partial<BookingSeries>) {
    return this.patch(this.t.series, "Series", id, patch);
  }
  async listActiveSeries() {
    return [...this.t.series.values()].filter((s) => s.status === "active").map(clone);
  }

  // Bookings
  async getBooking(id: string) {
    const b = this.t.bookings.get(id);
    return b ? clone(b) : null;
  }
  async listBookings(q: Parameters<Repo["listBookings"]>[0]) {
    const from = q.fromUtc ? Date.parse(q.fromUtc) : -Infinity;
    const to = q.toUtc ? Date.parse(q.toUtc) : Infinity;
    return [...this.t.bookings.values()]
      .filter(
        (b) =>
          (!q.businessId || b.businessId === q.businessId) &&
          (!q.staffId || b.staffId === q.staffId) &&
          (!q.seriesId || b.seriesId === q.seriesId) &&
          (!q.statuses || q.statuses.includes(b.status)) &&
          // overlap with [from, to)
          Date.parse(b.blockedEndUtc) > from &&
          Date.parse(b.blockedStartUtc) < to,
      )
      .sort((a, b) => a.startUtc.localeCompare(b.startUtc))
      .map(clone);
  }
  async createBookingWithLocks(data: Omit<Booking, "id">, lockIds: string[]) {
    // Single-threaded JS: check-then-write with no await in between is atomic.
    if (lockIds.some((id) => this.t.locks.has(id))) throw new SlotTakenError();
    const row = { ...clone(data), id: newId() };
    this.t.bookings.set(row.id, row);
    for (const id of lockIds) this.t.locks.set(id, row.id);
    return clone(row);
  }
  async updateBooking(id: string, patch: Partial<Booking>) {
    return this.patch(this.t.bookings, "Booking", id, patch);
  }
  async acquireLocks(bookingId: string, _staffId: string, lockIds: string[]) {
    if (lockIds.some((id) => this.t.locks.has(id) && this.t.locks.get(id) !== bookingId)) {
      throw new SlotTakenError();
    }
    for (const id of lockIds) this.t.locks.set(id, bookingId);
  }
  async releaseLocks(bookingId: string) {
    for (const [k, v] of this.t.locks) if (v === bookingId) this.t.locks.delete(k);
  }

  /** Test helper. */
  lockCount() {
    return this.t.locks.size;
  }
}
