import 'dotenv/config';
import process from 'node:process';
import { prisma } from '../db/prisma.js';
import { hashPassword } from '../lib/password.js';
import {
  normalizeUsername,
  validateDisplayName,
  validatePasswordStrength,
  validateUsername,
} from '../lib/validation.js';

const FOUNDER_SUPERADMINS = [
  {
    key: 'PARTH',
    defaultUsername: 'parth',
    defaultDisplayName: 'Parth Chaudhari',
    profileId: 14,
  },
  {
    key: 'HARIOM',
    defaultUsername: 'hariom',
    defaultDisplayName: 'Hariom Sandve',
    profileId: 9,
  },
  {
    key: 'SAMMED',
    defaultUsername: 'sammed',
    defaultDisplayName: 'Sammed Chaugule',
    profileId: 7,
  },
];

async function upsertFounderSuperAdmin(entry, fallbackPassword) {
  const rawUsername = process.env[`${entry.key}_USERNAME`] || entry.defaultUsername;
  const rawDisplayName = process.env[`${entry.key}_DISPLAY_NAME`] || entry.defaultDisplayName;
  const rawPassword = process.env[`${entry.key}_PASSWORD`] || fallbackPassword || '';

  const usernameResult = validateUsername(normalizeUsername(rawUsername));
  if (!usernameResult.valid) {
    throw new Error(`Invalid username for ${entry.key}: ${usernameResult.error}`);
  }

  const displayNameResult = validateDisplayName(rawDisplayName);
  if (!displayNameResult.valid) {
    throw new Error(`Invalid display name for ${entry.key}: ${displayNameResult.error}`);
  }

  const existing = await prisma.user.findUnique({
    where: { username: usernameResult.username },
    select: { id: true, username: true, role: true, isActive: true },
  });

  if (existing) {
    const updates = {
      role: 'SUPERADMIN',
      isActive: true,
    };

    if (rawPassword) {
      const pwCheck = validatePasswordStrength(rawPassword, usernameResult.username);
      if (!pwCheck.valid) {
        throw new Error(`Invalid password for ${entry.key}: ${pwCheck.error}`);
      }
      updates.passwordHash = await hashPassword(rawPassword);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: existing.id },
        data: updates,
        select: { id: true, username: true, displayName: true, role: true },
      });

      const profile = await tx.soluperProfile.findUnique({
        where: { id: entry.profileId },
        select: { id: true, userId: true },
      });
      if (profile && !profile.userId) {
        await tx.soluperProfile.update({
          where: { id: profile.id },
          data: { userId: user.id },
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: null,
          actorRole: 'SYSTEM',
          action: 'USER_ROLE_CHANGED',
          targetUserId: user.id,
          entityType: 'USER',
          entityId: user.id,
          beforeState: { role: existing.role, isActive: existing.isActive },
          afterState: { role: 'SUPERADMIN', isActive: true },
          metadata: { source: 'cli:seedSuperAdmins', profileId: entry.profileId },
        },
      });

      return user;
    });

    return { action: 'promoted', user: updated };
  }

  if (!rawPassword) {
    throw new Error(
      `Account "@${usernameResult.username}" does not exist yet. Provide ${entry.key}_PASSWORD (or SUPERADMIN_DEFAULT_PASSWORD) to create it.`,
    );
  }

  const pwCheck = validatePasswordStrength(rawPassword, usernameResult.username);
  if (!pwCheck.valid) {
    throw new Error(`Invalid password for ${entry.key}: ${pwCheck.error}`);
  }

  const passwordHash = await hashPassword(rawPassword);

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        username: usernameResult.username,
        displayName: displayNameResult.displayName,
        passwordHash,
        role: 'SUPERADMIN',
        isActive: true,
      },
      select: { id: true, username: true, displayName: true, role: true },
    });

    const profile = await tx.soluperProfile.findUnique({
      where: { id: entry.profileId },
      select: { id: true, userId: true },
    });
    if (profile && !profile.userId) {
      await tx.soluperProfile.update({
        where: { id: profile.id },
        data: { userId: user.id },
      });
    }

    await tx.auditLog.create({
      data: {
        actorUserId: null,
        actorRole: 'SYSTEM',
        action: 'BOOTSTRAP_SUPERADMIN_CREATED',
        targetUserId: user.id,
        entityType: 'USER',
        entityId: user.id,
        afterState: { username: user.username, role: 'SUPERADMIN' },
        metadata: { source: 'cli:seedSuperAdmins', profileId: entry.profileId },
      },
    });

    return user;
  });

  return { action: 'created', user: created };
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('Error: DATABASE_URL environment variable is required.');
    process.exitCode = 1;
    return;
  }

  const fallbackPassword = process.env.SUPERADMIN_DEFAULT_PASSWORD || '';
  for (const entry of FOUNDER_SUPERADMINS) {
    const res = await upsertFounderSuperAdmin(entry, fallbackPassword);
    console.log(
      `${res.action.toUpperCase()}: @${res.user.username} (${res.user.displayName}) -> ${res.user.role}`,
    );
  }
}

main()
  .catch((err) => {
    console.error('Failed to provision founder superadmins:', err?.message || err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
