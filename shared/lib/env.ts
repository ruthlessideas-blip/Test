import { fileURLToPath } from 'node:url';
/** Loads the root .env once. Real environment variables win over the file. */
export function loadEnv(): void { try { process.loadEnvFile(fileURLToPath(new URL('../../.env', import.meta.url))); } catch { /* no .env is fine */ } }
