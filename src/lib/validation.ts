import { z } from "zod";
import { LOCK_GRANULARITY_MIN } from "./scheduling/locks";

const onGrid = (label: string) =>
  z
    .number()
    .int()
    .min(0)
    .refine((n) => n % LOCK_GRANULARITY_MIN === 0, {
      message: `${label} must be a multiple of ${LOCK_GRANULARITY_MIN} minutes`,
    });

export const serviceSchema = z
  .object({
    name: z.string().min(1).max(120),
    description: z.string().max(2000).optional(),
    durationMin: onGrid("Duration").refine((n) => n > 0 && n <= 12 * 60, {
      message: "Duration must be between 15 minutes and 12 hours",
    }),
    bufferBeforeMin: onGrid("Buffer before").default(0),
    bufferAfterMin: onGrid("Buffer after").default(0),
    /** Full price, shown to the customer. Balance is paid in person. */
    priceCents: z.number().int().min(0),
    depositType: z.enum(["none", "fixed", "percent"]),
    /** Cents when fixed, 1..100 when percent. */
    depositValue: z.number().int().min(0),
    allowRecurring: z.boolean().default(false),
    active: z.boolean().default(true),
  })
  .refine(
    (s) => s.depositType !== "percent" || (s.depositValue >= 1 && s.depositValue <= 100),
    { message: "Percent deposit must be 1..100", path: ["depositValue"] },
  )
  .refine((s) => s.depositType !== "fixed" || s.depositValue <= s.priceCents, {
    message: "Deposit cannot exceed price",
    path: ["depositValue"],
  });

export type ServiceInput = z.infer<typeof serviceSchema>;

/** Deposit to charge online; the remainder is collected in person. */
export function depositCents(
  s: Pick<ServiceInput, "priceCents" | "depositType" | "depositValue">,
): number {
  switch (s.depositType) {
    case "none":
      return 0;
    case "fixed":
      return Math.min(s.depositValue, s.priceCents);
    case "percent":
      return Math.round((s.priceCents * s.depositValue) / 100);
  }
}

export const bookingRequestSchema = z.object({
  businessSlug: z.string().min(1),
  serviceId: z.string().min(1),
  staffId: z.string().min(1),
  start: z.iso.datetime(),
  customer: z.object({
    name: z.string().min(1).max(120),
    email: z.email(),
    phone: z.string().max(32).optional(),
    notes: z.string().max(1000).optional(),
  }),
  recurrence: z
    .object({
      intervalWeeks: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
      count: z.number().int().min(2).max(52).optional(),
    })
    .optional(),
});

export type BookingRequest = z.infer<typeof bookingRequestSchema>;
