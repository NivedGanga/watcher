import { describe, expect, it } from 'vitest';
import { validateProductionApi } from '../src/config';

const policy = "default-src 'self'; connect-src 'self' https://agentwatch-api-alpha.vercel.app; worker-src 'self'";

describe('production API configuration', () => {
  it('accepts the hosted API allowed by the deployed security policy', () => {
    expect(() => validateProductionApi('https://agentwatch-api-alpha.vercel.app/', policy)).not.toThrow();
  });

  it.each(['http://localhost:3001', 'http://127.0.0.1:3001', 'https://localhost:3001', 'http://agentwatch-api-alpha.vercel.app', 'https://wrong-api.example.com'])(
    'rejects a production build pointed at %s', (url) => {
      expect(() => validateProductionApi(url, policy)).toThrow('Production VITE_API_BASE_URL');
    },
  );
});
