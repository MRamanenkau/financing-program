-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('pending_for_approval', 'approved', 'rejected');

-- CreateEnum
CREATE TYPE "ReservationStatus" AS ENUM ('open', 'closed');

-- CreateEnum
CREATE TYPE "ReleaseIntent" AS ENUM ('repayment', 'cancellation');

-- CreateEnum
CREATE TYPE "LetterKind" AS ENUM ('application', 'release');

-- CreateEnum
CREATE TYPE "InboxDisposition" AS ENUM ('applied', 'rejected', 'rejected_insufficient', 'skipped');

-- CreateEnum
CREATE TYPE "AttemptOutcome" AS ENUM ('success', 'refusal');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Program" (
    "id" VARCHAR(128) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "limitMinor" BIGINT NOT NULL,
    "reservedMinor" BIGINT NOT NULL,
    "availableMinor" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Program_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Application" (
    "id" UUID NOT NULL,
    "programId" VARCHAR(128) NOT NULL,
    "invoiceId" VARCHAR(128) NOT NULL,
    "userId" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "invoiceCurrency" CHAR(3) NOT NULL,
    "status" "ApplicationStatus" NOT NULL,
    "reservationId" UUID,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Application_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Reservation" (
    "id" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "programId" VARCHAR(128) NOT NULL,
    "invoiceId" VARCHAR(128) NOT NULL,
    "invoiceAmountMinor" BIGINT NOT NULL,
    "invoiceCurrency" CHAR(3) NOT NULL,
    "programAmountMinor" BIGINT NOT NULL,
    "programCurrency" CHAR(3) NOT NULL,
    "rate" TEXT,
    "outstandingInvoiceMinor" BIGINT NOT NULL,
    "outstandingProgramMinor" BIGINT NOT NULL,
    "status" "ReservationStatus" NOT NULL,
    "causeId" VARCHAR(128) NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Reservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Release" (
    "id" UUID NOT NULL,
    "reservationId" UUID NOT NULL,
    "repaymentId" VARCHAR(128) NOT NULL,
    "intent" "ReleaseIntent" NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "invoiceCurrency" CHAR(3) NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "ApplicationStatus" NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "freedProgramMinor" BIGINT,
    "rate" TEXT,
    "causeId" VARCHAR(128),
    "decidedAt" TIMESTAMP(3),
    "pendingReservationId" UUID,

    CONSTRAINT "Release_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceOccupancy" (
    "invoiceId" VARCHAR(128) NOT NULL,
    "programId" VARCHAR(128) NOT NULL,
    "applicationId" UUID NOT NULL,
    "reservationId" UUID,

    CONSTRAINT "InvoiceOccupancy_pkey" PRIMARY KEY ("invoiceId")
);

-- CreateTable
CREATE TABLE "OutboxLetter" (
    "id" UUID NOT NULL,
    "kind" "LetterKind" NOT NULL,
    "programId" VARCHAR(128) NOT NULL,
    "invoiceId" VARCHAR(128) NOT NULL,
    "applicationId" UUID,
    "releaseId" UUID,
    "reservationId" UUID,
    "causeId" VARCHAR(128) NOT NULL,
    "userId" TEXT NOT NULL,
    "invoiceAmountMinor" BIGINT NOT NULL,
    "invoiceCurrency" CHAR(3) NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "publishedAt" TIMESTAMP(3),

    CONSTRAINT "OutboxLetter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InboxMessage" (
    "messageId" VARCHAR(128) NOT NULL,
    "programId" VARCHAR(128) NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "storedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "appliedAt" TIMESTAMP(3),
    "disposition" "InboxDisposition",
    "poison" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "InboxMessage_pkey" PRIMARY KEY ("messageId")
);

-- CreateTable
CREATE TABLE "ApplicationIdempotency" (
    "userId" TEXT NOT NULL,
    "idempotencyKey" VARCHAR(128) NOT NULL,
    "programId" VARCHAR(128) NOT NULL,
    "invoiceId" VARCHAR(128) NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "outcome" "AttemptOutcome" NOT NULL,
    "applicationId" UUID,
    "errorCode" TEXT,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApplicationIdempotency_pkey" PRIMARY KEY ("userId","idempotencyKey")
);

-- CreateTable
CREATE TABLE "RepaymentAttempt" (
    "repaymentId" VARCHAR(128) NOT NULL,
    "reservationId" UUID NOT NULL,
    "intent" "ReleaseIntent" NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "outcome" "AttemptOutcome" NOT NULL,
    "releaseId" UUID,
    "errorCode" TEXT,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RepaymentAttempt_pkey" PRIMARY KEY ("repaymentId")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_createdAt_idx" ON "User"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Application_reservationId_key" ON "Application"("reservationId");

-- CreateIndex
CREATE INDEX "Application_userId_occurredAt_idx" ON "Application"("userId", "occurredAt");

-- CreateIndex
CREATE INDEX "Application_programId_invoiceId_status_idx" ON "Application"("programId", "invoiceId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Reservation_applicationId_key" ON "Reservation"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "Release_repaymentId_key" ON "Release"("repaymentId");

-- CreateIndex
CREATE UNIQUE INDEX "Release_pendingReservationId_key" ON "Release"("pendingReservationId");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceOccupancy_applicationId_key" ON "InvoiceOccupancy"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceOccupancy_reservationId_key" ON "InvoiceOccupancy"("reservationId");

-- CreateIndex
CREATE UNIQUE INDEX "OutboxLetter_applicationId_key" ON "OutboxLetter"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "OutboxLetter_releaseId_key" ON "OutboxLetter"("releaseId");

-- CreateIndex
CREATE INDEX "OutboxLetter_publishedAt_programId_occurredAt_id_idx" ON "OutboxLetter"("publishedAt", "programId", "occurredAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ApplicationIdempotency_applicationId_key" ON "ApplicationIdempotency"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "RepaymentAttempt_releaseId_key" ON "RepaymentAttempt"("releaseId");

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_programId_fkey" FOREIGN KEY ("programId") REFERENCES "Program"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_programId_fkey" FOREIGN KEY ("programId") REFERENCES "Program"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Release" ADD CONSTRAINT "Release_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Release" ADD CONSTRAINT "Release_pendingReservationId_fkey" FOREIGN KEY ("pendingReservationId") REFERENCES "Reservation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceOccupancy" ADD CONSTRAINT "InvoiceOccupancy_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceOccupancy" ADD CONSTRAINT "InvoiceOccupancy_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboxLetter" ADD CONSTRAINT "OutboxLetter_programId_fkey" FOREIGN KEY ("programId") REFERENCES "Program"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboxLetter" ADD CONSTRAINT "OutboxLetter_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboxLetter" ADD CONSTRAINT "OutboxLetter_releaseId_fkey" FOREIGN KEY ("releaseId") REFERENCES "Release"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboxLetter" ADD CONSTRAINT "OutboxLetter_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationIdempotency" ADD CONSTRAINT "ApplicationIdempotency_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepaymentAttempt" ADD CONSTRAINT "RepaymentAttempt_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepaymentAttempt" ADD CONSTRAINT "RepaymentAttempt_releaseId_fkey" FOREIGN KEY ("releaseId") REFERENCES "Release"("id") ON DELETE SET NULL ON UPDATE CASCADE;

