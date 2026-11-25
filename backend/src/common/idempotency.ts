import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/**
 * Shared helpers for `Idempotency-Key` on create endpoints (orders [ORD-03], expenses [EXP-04]).
 * The client sends one random key per form; a retry with the same key returns the first result.
 */

/** Trim; treat empty as absent; reject absurd values. */
export function normalizeIdempotencyKey(raw?: string): string | null {
  const key = raw?.trim();
  if (!key) return null;
  if (key.length > 200) {
    throw new BadRequestException(
      'Idempotency-Key must be at most 200 characters',
    );
  }
  return key;
}

/** True if `err` is a unique-constraint violation on the given column. */
export function isUniqueViolationOn(err: unknown, column: string): boolean {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError)) return false;
  if (err.code !== 'P2002') return false;
  const target = (err.meta as { target?: string | string[] } | undefined)
    ?.target;
  const fields = Array.isArray(target) ? target : [String(target ?? '')];
  return fields.some((f) => f.includes(column) || f.includes('idempotencyKey'));
}
