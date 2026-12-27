import { execSync } from 'child_process';
import * as os from 'os';
import * as path from 'path';

/** Applies committed migrations to support_test (never migrate dev/reset in tests). */
export default function globalSetup() {
  const url =
    process.env.DATABASE_URL ??
    `postgresql://${os.userInfo().username}@localhost:5432/support_test?schema=public`;
  // Same strict guard as e2e-setup-env.ts: the parsed database name (URL path)
  // must end in `_test`; substring matches elsewhere in the URL do not count.
  let dbName: string | null = null;
  try {
    dbName = decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
  } catch {
    dbName = null;
  }
  if (!dbName || !/_test$/.test(dbName)) {
    throw new Error(
      'e2e global setup refuses DATABASE_URL whose database name does not end in "_test"',
    );
  }
  execSync('npx prisma migrate deploy', {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'inherit',
  });
}
