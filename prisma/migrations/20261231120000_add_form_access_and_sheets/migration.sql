-- CreateEnum
CREATE TYPE "FormAccessRole" AS ENUM ('EDITOR', 'VIEWER');

-- CreateTable
CREATE TABLE "ClubFormCollaborator" (
    "id" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accessRole" "FormAccessRole" NOT NULL DEFAULT 'VIEWER',
    "grantedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClubFormCollaborator_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClubFormSheet" (
    "id" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "filename" VARCHAR(180) NOT NULL,
    "mimeType" VARCHAR(120) NOT NULL DEFAULT 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    "workbookData" BYTEA NOT NULL,
    "rowCount" INTEGER NOT NULL DEFAULT 0,
    "visitCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClubFormSheet_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClubFormCollaborator_formId_userId_key" ON "ClubFormCollaborator"("formId", "userId");
CREATE INDEX "ClubFormCollaborator_userId_idx" ON "ClubFormCollaborator"("userId");
CREATE UNIQUE INDEX "ClubFormSheet_formId_key" ON "ClubFormSheet"("formId");

-- AddForeignKey
ALTER TABLE "ClubFormCollaborator" ADD CONSTRAINT "ClubFormCollaborator_formId_fkey" FOREIGN KEY ("formId") REFERENCES "ClubForm"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClubFormCollaborator" ADD CONSTRAINT "ClubFormCollaborator_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClubFormCollaborator" ADD CONSTRAINT "ClubFormCollaborator_grantedByUserId_fkey" FOREIGN KEY ("grantedByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClubFormSheet" ADD CONSTRAINT "ClubFormSheet_formId_fkey" FOREIGN KEY ("formId") REFERENCES "ClubForm"("id") ON DELETE CASCADE ON UPDATE CASCADE;
