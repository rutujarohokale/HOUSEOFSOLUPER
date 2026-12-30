-- AlterEnum
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'SUPERADMIN';

-- CreateEnum
CREATE TYPE "PostStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'PUBLISHED', 'REJECTED');

-- AlterTable
ALTER TABLE "AuditLog"
  ADD COLUMN "actorRole" VARCHAR(24),
  ADD COLUMN "entityType" VARCHAR(48),
  ADD COLUMN "entityId" VARCHAR(128),
  ADD COLUMN "beforeState" JSONB,
  ADD COLUMN "afterState" JSONB,
  ADD COLUMN "revertedAt" TIMESTAMP(3),
  ADD COLUMN "revertedByUserId" TEXT;

-- CreateTable
CREATE TABLE "SiteContentSection" (
    "sectionKey" VARCHAR(64) NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "data" JSONB NOT NULL,
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMP(3),
    "deletedByUserId" TEXT,
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteContentSection_pkey" PRIMARY KEY ("sectionKey")
);

-- CreateTable
CREATE TABLE "SiteContentRevision" (
    "id" TEXT NOT NULL,
    "sectionKey" VARCHAR(64) NOT NULL,
    "editorUserId" TEXT,
    "editorRole" VARCHAR(24) NOT NULL,
    "summary" VARCHAR(240) NOT NULL,
    "previousData" JSONB NOT NULL,
    "newData" JSONB NOT NULL,
    "revertedAt" TIMESTAMP(3),
    "revertedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteContentRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteMedia" (
    "id" TEXT NOT NULL,
    "filename" VARCHAR(160) NOT NULL,
    "mimeType" VARCHAR(32) NOT NULL,
    "data" BYTEA NOT NULL,
    "uploadedByUserId" TEXT,
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMP(3),
    "deletedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteMedia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BlogPost" (
    "id" TEXT NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "slug" VARCHAR(180) NOT NULL,
    "targetSection" VARCHAR(32) NOT NULL DEFAULT 'blogs',
    "summary" VARCHAR(400) NOT NULL,
    "content" TEXT NOT NULL,
    "coverImageUrl" VARCHAR(500),
    "status" "PostStatus" NOT NULL DEFAULT 'DRAFT',
    "authorUserId" TEXT NOT NULL,
    "reviewedByUserId" TEXT,
    "reviewNote" VARCHAR(500),
    "publishedAt" TIMESTAMP(3),
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMP(3),
    "deletedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BlogPost_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AuditLog_action_idx" ON "AuditLog"("action");
CREATE INDEX "AuditLog_entityType_idx" ON "AuditLog"("entityType");
CREATE INDEX "SiteContentSection_isDeleted_idx" ON "SiteContentSection"("isDeleted");
CREATE INDEX "SiteContentRevision_sectionKey_createdAt_idx" ON "SiteContentRevision"("sectionKey", "createdAt");
CREATE INDEX "SiteContentRevision_editorUserId_idx" ON "SiteContentRevision"("editorUserId");
CREATE INDEX "SiteMedia_uploadedByUserId_idx" ON "SiteMedia"("uploadedByUserId");
CREATE INDEX "SiteMedia_isDeleted_idx" ON "SiteMedia"("isDeleted");
CREATE UNIQUE INDEX "BlogPost_slug_key" ON "BlogPost"("slug");
CREATE INDEX "BlogPost_status_isDeleted_targetSection_idx" ON "BlogPost"("status", "isDeleted", "targetSection");
CREATE INDEX "BlogPost_authorUserId_isDeleted_idx" ON "BlogPost"("authorUserId", "isDeleted");

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_revertedByUserId_fkey" FOREIGN KEY ("revertedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SiteContentSection" ADD CONSTRAINT "SiteContentSection_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SiteContentSection" ADD CONSTRAINT "SiteContentSection_deletedByUserId_fkey" FOREIGN KEY ("deletedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SiteContentRevision" ADD CONSTRAINT "SiteContentRevision_sectionKey_fkey" FOREIGN KEY ("sectionKey") REFERENCES "SiteContentSection"("sectionKey") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SiteContentRevision" ADD CONSTRAINT "SiteContentRevision_editorUserId_fkey" FOREIGN KEY ("editorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SiteContentRevision" ADD CONSTRAINT "SiteContentRevision_revertedByUserId_fkey" FOREIGN KEY ("revertedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SiteMedia" ADD CONSTRAINT "SiteMedia_uploadedByUserId_fkey" FOREIGN KEY ("uploadedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SiteMedia" ADD CONSTRAINT "SiteMedia_deletedByUserId_fkey" FOREIGN KEY ("deletedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BlogPost" ADD CONSTRAINT "BlogPost_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BlogPost" ADD CONSTRAINT "BlogPost_reviewedByUserId_fkey" FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BlogPost" ADD CONSTRAINT "BlogPost_deletedByUserId_fkey" FOREIGN KEY ("deletedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
