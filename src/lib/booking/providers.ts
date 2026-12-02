import type { Interval } from "@/lib/scheduling/types";
import type { Booking, Business, Service, Staff } from "@/lib/data/types";

/**
 * External integrations behind small interfaces so the booking logic can be
 * tested and demoed without Stripe / Google / an email provider.
 * Real implementations: Stripe Connect, Google Calendar, Appwrite Messaging.
 */

export interface PaymentProvider {
  /** Start a deposit payment. Returns where to send the customer. */
  createDepositCheckout(args: {
    booking: Booking;
    business: Business;
    service: Service;
    successUrl: string;
    cancelUrl: string;
  }): Promise<{ sessionId: string; url: string }>;
  refundDeposit(args: { booking: Booking; business: Business }): Promise<void>;
}

export interface CalendarProvider {
  getBusy(staffId: string, from: Date, to: Date): Promise<Interval[]>;
  upsertEvent(args: {
    booking: Booking;
    business: Business;
    service: Service;
    staff: Staff;
  }): Promise<string | undefined>;
  deleteEvent(args: { booking: Booking }): Promise<void>;
}

export interface OutboundEmail {
  to: string;
  subject: string;
  text: string;
}

export interface Notifier {
  send(email: OutboundEmail): Promise<void>;
}

// ---------------------------------------------------------------------------
// Mock implementations
// ---------------------------------------------------------------------------

export class MockPayments implements PaymentProvider {
  refunds: string[] = [];
  async createDepositCheckout({ booking, successUrl, cancelUrl }: Parameters<PaymentProvider["createDepositCheckout"]>[0]) {
    const sessionId = `mock_cs_${booking.id}`;
    const q = new URLSearchParams({ success: successUrl, cancel: cancelUrl });
    return { sessionId, url: `/checkout/mock/${booking.id}?${q}` };
  }
  async refundDeposit({ booking }: { booking: Booking }) {
    this.refunds.push(booking.id);
  }
}

export class MockCalendar implements CalendarProvider {
  /** staffId -> busy intervals, to simulate Google Calendar events. */
  busy = new Map<string, Interval[]>();
  events = new Map<string, string>(); // bookingId -> eventId
  async getBusy(staffId: string, from: Date, to: Date) {
    return (this.busy.get(staffId) ?? []).filter(
      (b) => b.endMs > from.getTime() && b.startMs < to.getTime(),
    );
  }
  async upsertEvent({ booking }: { booking: Booking }) {
    const id = this.events.get(booking.id) ?? `mock_evt_${booking.id}`;
    this.events.set(booking.id, id);
    return id;
  }
  async deleteEvent({ booking }: { booking: Booking }) {
    this.events.delete(booking.id);
  }
}

export interface OutboxEntry extends OutboundEmail {
  id: number;
  sentAt: string;
}

export class MockNotifier implements Notifier {
  outbox: OutboxEntry[] = [];
  private seq = 0;
  async send(email: OutboundEmail) {
    this.outbox.unshift({ ...email, id: ++this.seq, sentAt: new Date().toISOString() });
    if (this.outbox.length > 200) this.outbox.pop();
  }
}
