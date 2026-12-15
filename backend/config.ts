import './loadEnv';
import path from 'path';

/**
 * Base URL for the Keycloak server, default postgresql://${DATABASE_USER}:${DATABASE_PW}@localhost:5432/db
 */
export const DATABASE_URL: string =
  process.env['DATABASE_URL'] ??
  'postgresql://postgres:postgres@localhost:5432/db';

/**
 * Base URL for the Keycloak server, default 'http://localhost:8080'
 */
export const KC_BASE_URL: string =
  process.env['KC_BASE_URL'] ?? 'http://localhost:8080';

/**
 * Base URL for the Backend server, default 'http://localhost:3000'
 */
export const API_BASE_URL: string =
  process.env['API_BASE_URL'] ?? 'http://localhost:3000';

/**
 * Base URL for the frontend, default 'http://localhost:4200'
 */
export const FRONTEND_BASE_URL: string =
  process.env['FRONTEND_BASE_URL'] ?? 'http://localhost:4200';

/**
 * Name for the Keycloak realm, default 'fh-realm'
 */
export const KC_REALM: string = process.env['KC_REALM'] ?? 'fh-realm';

/**
 * Name for the Keycloak client, default 'fh-app'
 */
export const KC_CLIENT: string = process.env['KC_CLIENT'] ?? 'fh-app';

/**
 * Keycloak admin username, default 'admin'
 */
export const KC_ADMIN_USER: string = process.env['KC_ADMIN_USER'] ?? 'admin';

/**
 * Password for the Keycloak admin user, default 'admin'
 */
export const KC_ADMIN_PASSWORD: string =
  process.env['KC_ADMIN_PASSWORD'] ?? 'admin';

/**
 * Client ID of the confidential service-account client the backend uses for the Keycloak admin API,
 * default 'fh-backend'
 */
export const KC_ADMIN_CLIENT_ID: string =
  process.env['KC_ADMIN_CLIENT_ID'] ?? 'fh-backend';

/**
 * Client secret of the service-account client, default 'fh-backend-dev-secret' (dev only!)
 */
export const KC_ADMIN_CLIENT_SECRET: string =
  process.env['KC_ADMIN_CLIENT_SECRET'] ?? 'fh-backend-dev-secret';

/**
 * Is Production Environment, default false
 */
export const PRODUCTION: boolean =
  process.env['PRODUCTION']?.toLowerCase() === 'true' ||
  process.env['PRODUCTION'] === '1';

/**
 * Directory where uploaded files (document library + case attachments) are stored on disk,
 * default '<backend>/uploads'. A relative path is resolved against the backend directory
 * (not process.cwd()), because res.sendFile() only accepts absolute paths.
 */
export const UPLOAD_DIR: string = path.resolve(
  __dirname,
  process.env['UPLOAD_DIR'] || 'uploads'
);

/**
 * Maximum allowed size in MB for a single uploaded file, default 25
 */
export const MAX_UPLOAD_SIZE_MB: number = Number(
  process.env['MAX_UPLOAD_SIZE_MB'] ?? 25
);

/**
 * Whether the org encryption is available, default false. Without it the key endpoints and all
 * encryption UI are off, and every organisation stores its data in plaintext as before. Once
 * any organisation has activated its encryption this can't be turned off again: the server
 * refuses to start (see util/encryptionConfig.ts).
 */
export const ORG_ENCRYPTION_ENABLED: boolean =
  process.env['ORG_ENCRYPTION_ENABLED']?.toLowerCase() === 'true' ||
  process.env['ORG_ENCRYPTION_ENABLED'] === '1';

/** Throws if a production instance still uses one of the dev secrets from .env.example */
export function assertProductionSecrets() {
  if (!PRODUCTION) return;

  const unchanged = [
    KC_ADMIN_CLIENT_SECRET === 'fh-backend-dev-secret' &&
      'KC_ADMIN_CLIENT_SECRET',
    new URL(DATABASE_URL).password === 'postgres' && 'POSTGRES_PASSWORD',
  ].filter(Boolean);

  if (unchanged.length > 0) {
    throw new Error(
      `PRODUCTION is set, but these still have their dev default: ${unchanged.join(', ')}`
    );
  }
}
