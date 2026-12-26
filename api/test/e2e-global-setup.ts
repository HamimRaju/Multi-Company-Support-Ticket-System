import { execSync } from 'child_process';
import * as os from 'os';
import * as path from 'path';

/** Applies committed migrations to support_test (never migrate dev/reset in tests). */
export default function globalSetup() {
  const url =
    process.env.DATABASE_URL ??
    `postgresql://${os.userInfo().username}@localhost:5432/support_test?schema=public`;
  if (!url.includes('support_test')) {
    throw new Error('e2e global setup refuses non-support_test DATABASE_URL');
  }
  execSync('npx prisma migrate deploy', {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'inherit',
  });
}
