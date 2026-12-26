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

if (!url.includes('support_test')) {
  throw new Error(
    `Refusing to run e2e tests against "${url.replace(/:[^:@/]+@/, ':***@')}" — use support_test.`,
  );
}

process.env.DATABASE_URL = url;
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'harbor-test-secret';
process.env.APP_ORIGIN = process.env.APP_ORIGIN ?? 'http://localhost:3000';
