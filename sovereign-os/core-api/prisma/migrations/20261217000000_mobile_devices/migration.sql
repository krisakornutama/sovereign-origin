-- CreateTable
CREATE TABLE "mobile_devices" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "device_id" TEXT,
    "label" TEXT,
    "revoked_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "last_seen" TIMESTAMPTZ,

    CONSTRAINT "mobile_devices_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "mobile_devices_user_id_idx" ON "mobile_devices"("user_id");
