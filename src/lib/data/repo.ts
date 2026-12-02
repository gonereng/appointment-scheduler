import type {
  AvailabilityExceptionRow,
  AvailabilityRuleRow,
  Booking,
  BookingSeries,
  BookingStatus,
  Business,
  Service,
  Staff,
} from "./types";

/** Thrown when a slot lock already exists (Appwrite: 409 on duplicate row ID). */
export class SlotTakenError extends Error {
  constructor(message = "That time was just booked by someone else.") {
    super(message);
    this.name = "SlotTakenError";
  }
}

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} not found`);
    this.name = "NotFoundError";
  }
}

type New<T extends { id: string }> = Omit<T, "id">;

/**
 * Storage boundary. Implemented by MockRepo (in-memory) now, and an Appwrite
 * TablesDB repo later. Nothing outside src/lib/data should know which.
 */
export interface Repo {
  // Businesses
  getBusinessBySlug(slug: string): Promise<Business | null>;
  getBusiness(id: string): Promise<Business | null>;
  getBusinessByOwner(ownerId: string): Promise<Business | null>;
  updateBusiness(id: string, patch: Partial<New<Business>>): Promise<Business>;

  // Services
  listServices(businessId: string): Promise<Service[]>;
  getService(id: string): Promise<Service | null>;
  createService(data: New<Service>): Promise<Service>;
  updateService(id: string, patch: Partial<New<Service>>): Promise<Service>;
  deleteService(id: string): Promise<void>;

  // Staff
  listStaff(businessId: string): Promise<Staff[]>;
  getStaff(id: string): Promise<Staff | null>;
  createStaff(data: New<Staff>): Promise<Staff>;
  updateStaff(id: string, patch: Partial<New<Staff>>): Promise<Staff>;
  deleteStaff(id: string): Promise<void>;

  // Availability
  listRules(staffId: string): Promise<AvailabilityRuleRow[]>;
  replaceRules(staffId: string, rules: Omit<AvailabilityRuleRow, "id" | "staffId">[]): Promise<void>;
  listExceptions(staffId: string): Promise<AvailabilityExceptionRow[]>;
  upsertException(data: New<AvailabilityExceptionRow>): Promise<AvailabilityExceptionRow>;
  deleteException(id: string): Promise<void>;

  // Series
  createSeries(data: New<BookingSeries>): Promise<BookingSeries>;
  getSeries(id: string): Promise<BookingSeries | null>;
  updateSeries(id: string, patch: Partial<New<BookingSeries>>): Promise<BookingSeries>;
  listActiveSeries(): Promise<BookingSeries[]>;

  // Bookings
  getBooking(id: string): Promise<Booking | null>;
  listBookings(q: {
    businessId?: string;
    staffId?: string;
    seriesId?: string;
    fromUtc?: string;
    toUtc?: string;
    statuses?: BookingStatus[];
  }): Promise<Booking[]>;
  /**
   * Atomically insert the booking and its slot locks.
   * Throws SlotTakenError if any lock exists; nothing is written in that case.
   */
  createBookingWithLocks(data: New<Booking>, lockIds: string[]): Promise<Booking>;
  updateBooking(id: string, patch: Partial<New<Booking>>): Promise<Booking>;
  /** Re-acquire locks for an existing booking (e.g. paid after hold expiry). */
  acquireLocks(bookingId: string, staffId: string, lockIds: string[]): Promise<void>;
  releaseLocks(bookingId: string): Promise<void>;
}
