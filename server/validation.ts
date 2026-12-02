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
export const tokenInput = z.string().trim().regex(/^(?:PA|RESET)-[A-Fa-f0-9]{32}$/).transform(value => value.toUpperCase());
export const idInput = z.uuid();
export const channelInput = z.enum(['recipient', 'santa']);
export const cursorInput = z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const optionalWish = z.string().trim().max(1000).default('');
export const wishlistInput = z.strictObject({
  wants: z.string().trim().min(1).max(1000), wantsSecond: optionalWish, wantsThird: optionalWish,
  interests: optionalWish, colors: optionalWish, size: optionalWish, avoid: optionalWish, extra: optionalWish,
});
