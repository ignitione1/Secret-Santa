import { z } from 'zod';

export class HttpError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export const fail = (status: number, message: string): never => { throw new HttpError(status, message); };
export function input<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new HttpError(400, 'Проверьте заполнение и длину полей.');
  return result.data;
}

export const normalize = (value: string) => value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('ru');
export const passwordMinLength = 6;
export const passwordMaxLength = 128;
export const passwordInput = z.string().min(passwordMinLength).max(passwordMaxLength);
export const nameInput = z.string().trim().min(3).max(100).transform(value => value.replace(/\s+/gu, ' '))
  .refine(value => value.includes(' ') && /^\p{L}[\p{L}\p{M}\p{N} .'’\-–]*$/u.test(value));
export const loginInput = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{2,31}$/);
export const invitationAlphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const invitationLength = 6;
const shortCodePattern = new RegExp(`^[${invitationAlphabet}]{${invitationLength}}$`);
const groupedCodePattern = new RegExp(`^[${invitationAlphabet}]{12}$`);
const legacyCodePattern = /^(?:PA|RESET)-[A-F0-9]{32}$/;
export const tokenInput = z.string().trim().max(64).transform((value, context) => {
  const upper = value.toUpperCase();
  if (legacyCodePattern.test(upper)) return upper;
  const compact = upper.replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (shortCodePattern.test(compact)) return compact;
  if (groupedCodePattern.test(compact)) return [compact.slice(0, 4), compact.slice(4, 8), compact.slice(8)].join('-');
  context.addIssue({ code: 'custom', message: 'Некорректный формат кода.' });
  return z.NEVER;
});
export const idInput = z.uuid();
export const channelInput = z.enum(['recipient', 'santa']);
export const cursorInput = z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const optionalWish = z.string().trim().max(1000).default('');
export const wishlistInput = z.strictObject({
  wants: z.string().trim().min(1).max(1000), wantsSecond: optionalWish, wantsThird: optionalWish,
  interests: optionalWish, colors: optionalWish, size: optionalWish, avoid: optionalWish, extra: optionalWish,
});
