import 'dotenv/config';
import process from 'node:process';
import { prisma } from '../db/prisma.js';
import { seedProfiles } from '../lib/profileSeed.js';

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('Error: DATABASE_URL environment variable is required.');
    process.exitCode = 1;
    return;
  }

  const summary = await seedProfiles(prisma);
  console.log(
    `Profile seed complete: created ${summary.created}, skipped ${summary.skipped}, total ${summary.total}.`,
  );
}

main()
  .catch((err) => {
    console.error('Profile seed failed:', err?.message || 'Unexpected error');
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
