-- Additive only: fingerprint device (eSSL K21 Pro, ZKTeco ADMS push) tables + labourers.biometric_pin. [BIO-01]
-- AlterTable
ALTER TABLE "labourers" ADD COLUMN     "biometric_pin" TEXT;

-- CreateTable
CREATE TABLE "biometric_devices" (
    "id" SERIAL NOT NULL,
    "serial_number" TEXT NOT NULL,
    "name" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "allowed_ips" TEXT,
    "last_seen_at" TIMESTAMP(3),
    "last_ip" TEXT,
    "push_version" TEXT,
    "info" JSONB,
    "att_stamp" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "biometric_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biometric_punches" (
    "id" SERIAL NOT NULL,
    "device_id" INTEGER NOT NULL,
    "pin" TEXT NOT NULL,
    "punched_at" TIMESTAMP(3) NOT NULL,
    "punch_date" DATE NOT NULL,
    "status" INTEGER,
    "verify" INTEGER,
    "workcode" TEXT,
    "labourer_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "biometric_punches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biometric_device_users" (
    "id" SERIAL NOT NULL,
    "device_id" INTEGER NOT NULL,
    "pin" TEXT NOT NULL,
    "name" TEXT,
    "is_admin" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "biometric_device_users_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "biometric_devices_serial_number_key" ON "biometric_devices"("serial_number");

-- CreateIndex
CREATE INDEX "biometric_punches_punch_date_idx" ON "biometric_punches"("punch_date");

-- CreateIndex
CREATE INDEX "biometric_punches_labourer_id_punch_date_idx" ON "biometric_punches"("labourer_id", "punch_date");

-- CreateIndex
CREATE UNIQUE INDEX "biometric_punches_device_id_pin_punched_at_key" ON "biometric_punches"("device_id", "pin", "punched_at");

-- CreateIndex
CREATE UNIQUE INDEX "biometric_device_users_device_id_pin_key" ON "biometric_device_users"("device_id", "pin");

-- CreateIndex
CREATE UNIQUE INDEX "labourers_biometric_pin_key" ON "labourers"("biometric_pin");

-- AddForeignKey
ALTER TABLE "biometric_punches" ADD CONSTRAINT "biometric_punches_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "biometric_devices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biometric_punches" ADD CONSTRAINT "biometric_punches_labourer_id_fkey" FOREIGN KEY ("labourer_id") REFERENCES "labourers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biometric_device_users" ADD CONSTRAINT "biometric_device_users_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "biometric_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

