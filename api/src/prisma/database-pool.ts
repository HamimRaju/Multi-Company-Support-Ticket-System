import { existsSync, readFileSync } from 'fs';
import * as path from 'path';
import type { PoolConfig } from 'pg';

const CA_CERT_FILENAME = 'prod-ca-2021.crt';

function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === '' ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.endsWith('.local')
  );
}

/**
 * Resolve the absolute path of the Supabase CA certificate.
 * Preference: DATABASE_SSL_ROOT_CERT / PGSSLROOTCERT env override, then a
 * search upward from this file and from the working directory for
 * `prod-ca-2021.crt` (project root, i.e. `../prod-ca-2021.crt` relative to
 * the `api/` directory). Returns null when no certificate is found.
 */
export function resolveDatabaseCaCertPath(): string | null {
  const fromEnv =
    process.env.DATABASE_SSL_ROOT_CERT ?? process.env.PGSSLROOTCERT;
  if (fromEnv) {
    return path.resolve(fromEnv);
  }

  const seen = new Set<string>();
  const starts = [__dirname, process.cwd()];
  for (const start of starts) {
    let dir = path.resolve(start);
    for (let depth = 0; depth < 8; depth++) {
      const candidate = path.join(dir, CA_CERT_FILENAME);
      if (!seen.has(candidate)) {
        seen.add(candidate);
        if (existsSync(candidate)) return candidate;
      }
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return null;
}

function missingCertError(): Error {
  return new Error(
    `${CA_CERT_FILENAME} not found. Place the Supabase CA certificate at the ` +
      `project root (../${CA_CERT_FILENAME} relative to api/) or set ` +
      `DATABASE_SSL_ROOT_CERT to its absolute path. Refusing to connect to a ` +
      `remote database without verified TLS.`,
  );
}

function readCaCert(): string {
  const certPath = resolveDatabaseCaCertPath();
  if (!certPath || !existsSync(certPath)) {
    throw missingCertError();
  }
  let ca: string;
  try {
    ca = readFileSync(certPath, 'utf8');
  } catch {
    // Unreadable (e.g. permissions): fail closed, never fall back to no TLS.
    throw new Error(
      `${CA_CERT_FILENAME} at DATABASE_SSL_ROOT_CERT is not readable. ` +
        `Refusing to connect to a remote database without verified TLS.`,
    );
  }
  if (!ca.includes('-----BEGIN CERTIFICATE-----')) {
    throw new Error(
      `${CA_CERT_FILENAME} at DATABASE_SSL_ROOT_CERT is not a valid PEM ` +
        `certificate. Refusing to connect to a remote database without ` +
        `verified TLS.`,
    );
  }
  return ca;
}

function parseDatabaseUrl(connectionString: string): URL {
  try {
    return new URL(connectionString);
  } catch {
    throw new Error('DATABASE_URL is not a valid URL');
  }
}

/**
 * Build the `pg` PoolConfig used by PrismaPg (seed and runtime client).
 *
 * For remote hosts, TLS is verified against the Supabase CA certificate by
 * passing the CA contents explicitly as `ssl.ca` to the pg driver, with
 * certificate and hostname verification left enabled
 * (`rejectUnauthorized: true`, and no custom `checkServerIdentity`).
 *
 * Note: `sslmode`/`sslrootcert` are stripped from the copy of the URL handed
 * to pg. When both a connection string and an `ssl` object are supplied, the
 * pg connection-string parser overwrites the explicit `ssl` object with the
 * (empty) ssl config derived from `sslmode` in the URL — which silently
 * drops the CA and falls back to Node's default trust store, producing
 * "self-signed certificate in certificate chain" against Supabase.
 *
 * Local hosts (localhost / loopback / *.local, e.g. Docker dev and the
 * isolated e2e test database) are returned unchanged: they serve no TLS
 * certificate to verify against.
 */
export function buildPgPoolConfig(connectionString: string): PoolConfig {
  const url = parseDatabaseUrl(connectionString);
  if (isLocalHost(url.hostname)) {
    return { connectionString };
  }

  const ca = readCaCert();
  url.searchParams.delete('sslmode');
  url.searchParams.delete('sslrootcert');
  url.searchParams.delete('sslcert');
  url.searchParams.delete('sslkey');
  url.searchParams.delete('uselibpqcompat');
  url.searchParams.delete('sslnegotiation');

  return {
    connectionString: url.toString(),
    ssl: { ca, rejectUnauthorized: true },
  };
}

/**
 * Equivalent secure URL for the Prisma CLI datasource config
 * (`prisma7.config.ts`), whose engine parses the URL itself rather than
 * going through node-postgres. Remote URLs get `sslmode=verify-full` plus
 * `sslrootcert` pointing at the resolved CA certificate; local URLs are
 * returned unchanged.
 *
 * By default (`requireCaCert: true`) this fails closed when the certificate
 * is missing — the right behaviour for commands that actually connect
 * (`migrate deploy/status`, `db seed`, ...). Pass `requireCaCert: false`
 * only for commands that never open a database connection (e.g.
 * `prisma generate` during a hosted build, where a runtime-only secret file
 * such as Render's `/etc/secrets/prod-ca-2021.crt` does not exist yet): the
 * URL is still built with `verify-full` + `sslrootcert` whenever a cert path
 * resolves (e.g. from `DATABASE_SSL_ROOT_CERT`), but no file is read and its
 * existence is not required, because `generate` does not connect.
 */
export function toSecureDatabaseUrl(
  connectionString: string,
  options: { requireCaCert?: boolean } = {},
): string {
  const requireCaCert = options.requireCaCert ?? true;
  const url = parseDatabaseUrl(connectionString);
  if (isLocalHost(url.hostname)) {
    return connectionString;
  }
  const certPath = resolveDatabaseCaCertPath();
  if (!certPath || (requireCaCert && !existsSync(certPath))) {
    if (requireCaCert) throw missingCertError();
    // Non-connecting command (e.g. `prisma generate`): never read or require
    // the certificate. The URL returned here is not used to connect.
    return connectionString;
  }
  url.searchParams.set('sslmode', 'verify-full');
  url.searchParams.set('sslrootcert', certPath);
  return url.toString();
}
