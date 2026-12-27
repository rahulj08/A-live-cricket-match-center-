-- CreateEnum
CREATE TYPE "ChatModerationStatus" AS ENUM ('APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "ChatMessage" ADD COLUMN     "moderationReason" TEXT,
ADD COLUMN     "status" "ChatModerationStatus" NOT NULL DEFAULT 'APPROVED';

-- CreateIndex
CREATE INDEX "ChatMessage_matchId_createdAt_idx" ON "ChatMessage"("matchId", "createdAt");
