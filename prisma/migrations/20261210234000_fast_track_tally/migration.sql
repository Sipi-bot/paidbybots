-- CreateTable
CREATE TABLE "FastTrackTally" (
    "id" TEXT NOT NULL,
    "paid" INTEGER NOT NULL DEFAULT 0,
    "listed" INTEGER NOT NULL DEFAULT 0,
    "rejected" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FastTrackTally_pkey" PRIMARY KEY ("id")
);

INSERT INTO "FastTrackTally" ("id", "paid", "listed", "rejected", "updatedAt")
VALUES ('aggregate', 0, 0, 0, CURRENT_TIMESTAMP);
