-- L-1: fixed group per labourer (SAWMILL / FACTORY). Additive; null = not set yet.
ALTER TABLE "labourers" ADD COLUMN "work_group" TEXT;
