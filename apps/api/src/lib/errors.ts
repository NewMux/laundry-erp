import { formatMoney, type CurrencyCode, type Lang } from '@laundry/shared';
import errorsAr from '@laundry/shared/locales/errors.ar.json' with { type: 'json' };

/**
 * How to say an error in another language when its English message has values in it: a key of
 * errors.ar.json → byKey, and the values. Errors with a fixed message need none: they are
 * translated by their English text (byMessage). Amounts are passed as numbers and written in the
 * shop's currency.
 */
export interface ErrorText {
  key: string;
  params?: Record<string, string | number>;
}

export class AppError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public details?: unknown,
    public text?: ErrorText,
  ) {
    super(message);
  }
}

export const notFound = (what = 'Record') => new AppError(404, 'NOT_FOUND', `${what} not found`, undefined, { key: 'NOT_FOUND', params: { what } });
export const forbidden = (msg = 'You do not have permission to do this') => new AppError(403, 'FORBIDDEN', msg);
export const badRequest = (msg: string, details?: unknown, text?: ErrorText) => new AppError(400, 'BAD_REQUEST', msg, details, text);
export const conflict = (msg: string, code = 'CONFLICT') => new AppError(409, code, msg);

const AR = errorsAr as {
  byMessage: Record<string, string>;
  byKey: Record<string, string>;
  byCode: Record<string, string>;
  entities: Record<string, string>;
};
const MONEY_PARAMS = new Set(['amount', 'outstanding', 'limit', 'balance']);

/**
 * The message to send for an error: English as thrown, or Arabic from errors.ar.json (by key with
 * its values, else by the English text, else a general message for the error code). A message with
 * no translation yet stays in English rather than being lost.
 */
export function localizeError(lang: Lang, currency: CurrencyCode, code: string, message: string, text?: ErrorText): string {
  if (lang !== 'ar') return message;
  const template = text?.key ? AR.byKey[text.key] : undefined;
  if (template) {
    return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => {
      const v = text?.params?.[k];
      if (v === undefined) return '';
      if (k === 'what') return AR.entities[String(v)] ?? String(v);
      if (MONEY_PARAMS.has(k) && typeof v === 'number') return formatMoney(v, currency, { lang: 'ar' });
      // A known English message inside another (a validation rule's own wording) is translated too.
      if (typeof v === 'string' && AR.byMessage[v]) return AR.byMessage[v];
      return String(v);
    });
  }
  return AR.byMessage[message] ?? AR.byCode[code] ?? message;
}
