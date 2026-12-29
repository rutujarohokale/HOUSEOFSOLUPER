import { SOLUPERS_DATA } from '../../prisma/solupersSeedData.js';
import { prisma as defaultPrisma } from '../db/prisma.js';

/**
 * Idempotently seed initial SoluperProfile rows from canonical SOLUPERS_DATA.
 * Existing profiles (including edited ones) are never overwritten or reset.
 */
export async function seedProfiles(prisma = defaultPrisma, profiles = SOLUPERS_DATA) {
  const existingRows = await prisma.soluperProfile.findMany({
    select: { id: true },
  });
  const existingIds = new Set(existingRows.map((row) => row.id));

  let created = 0;
  let skipped = 0;

  for (let index = 0; index < profiles.length; index += 1) {
    const entry = profiles[index];
    if (existingIds.has(entry.id)) {
      skipped += 1;
      continue;
    }

    try {
      await prisma.soluperProfile.create({
        data: {
          id: entry.id,
          orderIndex: index,
          name: entry.name,
          role: entry.role,
          category: entry.category,
          status: entry.status,
          roleGroup: entry.roleGroup ?? null,
          image: entry.image,
          bio: entry.bio,
          location: entry.location,
          joined: entry.joined,
          commits: entry.commits ?? 0,
          projects: entry.projects ?? 0,
          skills: Array.isArray(entry.skills) ? entry.skills : [],
          social: entry.social && typeof entry.social === 'object' ? entry.social : {},
          gradient: entry.gradient || 'from-amber-500 to-yellow-500',
          featured: Boolean(entry.featured),
          personalAchievements: Array.isArray(entry.personalAchievements)
            ? entry.personalAchievements
            : [],
        },
      });
      existingIds.add(entry.id);
      created += 1;
    } catch (err) {
      if (err?.code === 'P2002') {
        skipped += 1;
        continue;
      }
      throw err;
    }
  }

  return {
    created,
    skipped,
    total: profiles.length,
  };
}
