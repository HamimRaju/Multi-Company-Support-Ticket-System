import * as os from 'os';

/**
 * Runs before the test app imports its modules. The e2e suite is hard-bound to
 * the isolated `support_test` database — refuse to run against anything else
 * (support_dev must never be touched by tests). Override DATABASE_URL only
 * with another *_test database, e.g. the Docker credentials from .env.example.
 */
const url =
  process.env.DATABASE_URL ??
  `postgresql://${os.userInfo().username}@localhost:5432/support_test?schema=public`;

// Strict guard: parse the actual database name from the URL path and require
// it to end in `_test`. A substring check on the whole URL is not sufficient
// (e.g. a user/host containing "support_test" on a dev database would pass).
let dbName: string | null = null;
try {
  dbName = decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
} catch {
  dbName = null;
}

if (!dbName || !/_test$/.test(dbName)) {
  throw new Error(
    'Refusing to run e2e tests: DATABASE_URL must point to a dedicated database whose name ends in "_test" (e.g. support_test).',
  );
}

process.env.DATABASE_URL = url;
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'harbor-test-secret';
process.env.APP_ORIGIN = process.env.APP_ORIGIN ?? 'http://localhost:3000';
