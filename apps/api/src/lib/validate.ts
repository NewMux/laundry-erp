import { z } from 'zod';
import { isValidDate, roundMoney } from '@laundry/shared';
import { AppError } from './errors';
import { currentCurrency, currentLang } from './request-context';

const arabicIssues = z.locales.ar().localeError;

/** Validate input; the first problem becomes a 400 VALIDATION error, in Arabic for Arabic requests. */
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const r = currentLang() === 'ar' ? schema.safeParse(data, { error: arabicIssues }) : schema.safeParse(data);
  if (!r.success) {
    const first = r.error.issues[0];
    const where = first?.path?.length ? `${first.path.join('.')}: ` : '';
    const message = first?.message ?? 'Invalid input';
    throw new AppError(400, 'VALIDATION', `${where}${message}`, r.error.issues, { key: 'VALIDATION', params: { field: where, message } });
  }
  return r.data;
}

/** Common field schemas. Amounts are rounded to the shop currency's decimals (3, or 2 for SAR, AED and QAR). */
export const zMoney = z.coerce.number().min(0).max(1_000_000).transform((v) => roundMoney(v, currentCurrency()));
export const zSignedMoney = z.coerce.number().min(-1_000_000).max(1_000_000).transform((v) => roundMoney(v, currentCurrency()));
export const zDate = z.string().refine(isValidDate, 'Invalid date (YYYY-MM-DD)');
export const zMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Invalid month (YYYY-MM)');
export const zId = z.string().min(1).max(64);
export const zOptStr = (max = 500) =>
  z
    .string()
    .max(max)
    .nullish()
    .transform((v) => (v === undefined ? undefined : v === null || v.trim() === '' ? null : v.trim()));

export const zPaging = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
