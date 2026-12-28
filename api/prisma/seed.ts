import { PrismaPg } from '@prisma/adapter-pg';
import * as argon2 from 'argon2';
import { Pool } from 'pg';
import { PrismaClient } from '../src/generated/prisma/client';
import type { Role } from '../src/generated/prisma/enums';
import { buildPgPoolConfig } from '../src/prisma/database-pool';

/**
 * Idempotent fictional seed: 2 companies, ADMIN/AGENT/CUSTOMER test logins in each,
 * plus a second customer in Company A for same-tenant owner-isolation tests.
 * Demo password (fake data only, documented in README/PROGRESS): HarborDemo123!
 */
const DEMO_PASSWORD = 'HarborDemo123!';

interface SeedUser {
  name: string;
  email: string;
  role: Role;
}

const SEED: Record<string, SeedUser[]> = {
  'Company A': [
    { name: 'Ada Admin', email: 'admin@company-a.harbor.test', role: 'ADMIN' },
    { name: 'Alex Agent', email: 'agent@company-a.harbor.test', role: 'AGENT' },
    { name: 'Casey Customer', email: 'customer@company-a.harbor.test', role: 'CUSTOMER' },
    { name: 'Robin Customer', email: 'customer2@company-a.harbor.test', role: 'CUSTOMER' },
  ],
  'Company B': [
    { name: 'Bea Admin', email: 'admin@company-b.harbor.test', role: 'ADMIN' },
    { name: 'Ben Agent', email: 'agent@company-b.harbor.test', role: 'AGENT' },
    { name: 'Cory Customer', email: 'customer@company-b.harbor.test', role: 'CUSTOMER' },
  ],
};

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not set');
  const pool = new Pool(buildPgPoolConfig(connectionString));
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  const passwordHash = await argon2.hash(DEMO_PASSWORD);

  try {
    for (const [companyName, users] of Object.entries(SEED)) {
      const company = await prisma.company.upsert({
        where: { name: companyName },
        update: {},
        create: { name: companyName },
      });
      for (const user of users) {
        await prisma.user.upsert({
          where: { email: user.email },
          update: {
            name: user.name,
            companyId: company.id,
            passwordHash,
            role: user.role,
            active: true,
          },
          create: {
            name: user.name,
            email: user.email,
            companyId: company.id,
            passwordHash,
            role: user.role,
            active: true,
          },
        });
      }
    }
    const [companies, users] = await Promise.all([
      prisma.company.count(),
      prisma.user.count(),
    ]);
    console.log(`Seed complete: ${companies} companies, ${users} users (idempotent).`);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
