import { ForbiddenException } from '@nestjs/common';
import type { Prisma, PrismaClient } from '@prisma/client';

/**
 * Who may change a recorded entry (order payment, expense). [A-5]
 *
 * The one place this rule lives, so roles can grow later (A-2) without hunting for special cases:
 *  - the person who recorded it, or
 *  - an owner (`users.role = 'owner'`).
 * Everyone can still SEE every entry; this only governs edit / delete.
 * The role is read from the database on each request (not from the login token), so a role
 * change applies immediately.
 */
export const ROLE_OWNER = 'owner';

export type Actor = { id: number; role: string };

type Db = Pick<PrismaClient, 'user'> | Prisma.TransactionClient;

export async function loadActor(
  db: Db,
  userId: number | undefined | null,
): Promise<Actor | null> {
  if (!userId) return null;
  const u = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true },
  });
  return u ? { id: u.id, role: u.role } : null;
}

export function canChangeRecord(
  actor: Actor | null,
  createdById: number | null | undefined,
): boolean {
  if (!actor) return false;
  if (actor.role === ROLE_OWNER) return true;
  return createdById != null && createdById === actor.id;
}

/** Throws 403 with a message people can act on. */
export function assertCanChangeRecord(
  actor: Actor | null,
  record: {
    createdById: number | null;
    createdBy?: { username: string } | null;
  },
  what: string,
) {
  if (canChangeRecord(actor, record.createdById)) return;
  const who = record.createdBy?.username;
  throw new ForbiddenException(
    who
      ? `This ${what} was recorded by ${who}. Only ${who} or the owner can change it.`
      : `Only the owner can change this ${what}.`,
  );
}

/** Account as shown to every user: its name, plus the owner when the name doesn't already say it. [A-4] */
export type AccountView = {
  id: number;
  name: string;
  label: string;
  subType: string | null;
  ownerId: number | null;
  ownerName: string | null;
};

export const ACCOUNT_VIEW_SELECT = {
  id: true,
  name: true,
  subType: true,
  userId: true,
  user: { select: { username: true } },
} as const;

export function accountView(
  a:
    | {
        id: number;
        name: string;
        subType: string | null;
        userId: number | null;
        user?: { username: string } | null;
      }
    | null
    | undefined,
): AccountView | null {
  if (!a) return null;
  const ownerName = a.user?.username ?? null;
  const name = a.name.trim();
  const label =
    ownerName && !name.toLowerCase().includes(ownerName.toLowerCase())
      ? `${name} · ${ownerName}`
      : name;
  return {
    id: a.id,
    name,
    label,
    subType: a.subType,
    ownerId: a.userId,
    ownerName,
  };
}
