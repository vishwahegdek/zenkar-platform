-- A-5: user roles (owner / member). Additive; everyone starts as member.
ALTER TABLE "users" ADD COLUMN "role" TEXT NOT NULL DEFAULT 'member';
