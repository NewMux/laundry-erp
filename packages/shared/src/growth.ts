import { z } from 'zod';
import { DISCOUNT_TYPES } from './enums';
import { slotInstant } from './handover';
import { roundMoney } from './money';
import type { CurrencyCode } from './currency';

/** How late an order may be before the on-time promise counts it. */
export const LATE_GRACE_MS = 30 * 60 * 1000;

/** When an app order has to be ready (collected at the shop) or at the door (delivered). */
export function promiseOf(o: { outbound: string; promisedAt?: Date | string | null; deliverySlot?: unknown }): Date | null {
  const slot = o.deliverySlot as { date?: string; endHour?: number } | null | undefined;
  if (o.outbound === 'DELIVERY' && slot?.date && slot.endHour !== undefined) return slotInstant(slot.date, slot.endHour);
  return o.promisedAt ? new Date(o.promisedAt) : null;
}

export const isLate = (promise: Date | null, at: Date) => !!promise && at.getTime() > promise.getTime() + LATE_GRACE_MS;

export const ISSUE_KINDS = ['LATE', 'MISSING', 'DAMAGED', 'NOT_CLEAN', 'PRICE', 'OTHER'] as const;
export type IssueKind = (typeof ISSUE_KINDS)[number];
/** Days after an order is handed back during which a problem can be reported. */
export const ISSUE_DAYS = 14;
/** The laundry gets this long to sort a problem out before the customer can bring Ghassla in. */
export const ESCALATE_AFTER_MS = 24 * 60 * 60 * 1000;

export const REPEAT_DAYS = [7, 14, 28] as const;
export const MAX_REPEATS = 5;
export const MAX_PROMOS = 50;

/** Codes as people type them: spaces, dashes and small letters don't matter. */
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const promoSchema = z
  .object({
    code: z.string().max(40).transform(cleanCode).refine((c) => c.length >= 3, 'Use at least 3 letters or numbers'),
    kind: z.enum(DISCOUNT_TYPES),
    value: z.number().positive().max(10_000),
    maxDiscount: z.number().positive().max(10_000).nullable().default(null),
    minOrder: z.number().min(0).max(10_000).default(0),
    firstOrderOnly: z.boolean().default(false),
    maxUses: z.number().int().min(1).max(100000).nullable().default(null),
    endsOn: day.nullable().default(null),
    isActive: z.boolean().default(true),
  })
  .refine((p) => p.kind !== 'PERCENT' || p.value <= 100, { message: 'A discount cannot be more than 100%', path: ['value'] });
export type PromoInput = z.infer<typeof promoSchema>;

/** Ghassla's fee on a delivered order: a share of its value before VAT and without the driver charge. */
export function commissionOf(o: { netAmount: number; driverFee: number; vatRate: number; vatIncluded: boolean }, percent: number, currency?: CurrencyCode): number {
  const driver = o.vatIncluded ? o.driverFee / (1 + o.vatRate / 100) : o.driverFee;
  return Math.max(0, roundMoney(((o.netAmount - driver) * percent) / 100, currency));
}
