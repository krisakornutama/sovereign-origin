-- CreateTable
CREATE TABLE "pairing_lockouts" (
    "key" TEXT NOT NULL,
    "failed_count" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT "pairing_lockouts_pkey" PRIMARY KEY ("key")
);
