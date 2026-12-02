import type { Booking, BookingStatus, DepositStatus } from "@/lib/data/types";

export const statusLabel: Record<BookingStatus, { label: string; color: "gray" | "green" | "yellow" | "red" | "blue" }> = {
  pending: { label: "Awaiting deposit", color: "yellow" },
  confirmed: { label: "Confirmed", color: "green" },
  cancelled: { label: "Cancelled", color: "gray" },
  expired: { label: "Expired", color: "gray" },
  completed: { label: "Completed", color: "blue" },
  no_show: { label: "No-show", color: "red" },
};

export const depositLabel: Record<DepositStatus, string> = {
  none: "No deposit",
  pending: "Deposit pending",
  paid: "Deposit paid",
  refunded: "Deposit refunded",
  forfeited: "Deposit kept",
};

export const isUpcoming = (b: Booking, now: number) => Date.parse(b.endUtc) >= now;
