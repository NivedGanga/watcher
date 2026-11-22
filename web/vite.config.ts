import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { REQUIRED_ENV, validateProductionApi } from './src/config.ts';

export default defineConfig(({ mode, command }) => {
  // A missing required variable fails the build (and dev) with its name.
  const env = { ...loadEnv(mode, import.meta.dirname, ''), ...process.env };
  const missing = REQUIRED_ENV.filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}. ` +
        `Set ${missing.length > 1 ? 'them' : 'it'} in web/.env.local (see README).`,
    );
  }

  if (command === 'build') {
    const config = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8'));
    const policy = config.headers.flatMap((rule: { headers: { key: string; value: string }[] }) => rule.headers)
      .find((header: { key: string }) => header.key === 'Content-Security-Policy')?.value ?? '';
    validateProductionApi(env.VITE_API_BASE_URL!, policy);
  }

  return {
    plugins: [react()],
    resolve: {
      // @firebase/auth and firebase/app must share one @firebase/app instance
      // or component registration lands in a different registry (blank page:
      // "Component auth has not been registered yet").
      dedupe: ['@firebase/app', '@firebase/component'],
    },
    build: {
      target: 'es2020',
    },
  };
});
