import { afterEach, describe, expect, it, vi } from 'vitest';

const load = () => import('./config');

describe('config', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('takes its values from the environment', async () => {
    vi.stubEnv('VITE_DOMAIN_ROOT', 'https://example.com');
    vi.stubEnv('VITE_SERVER_URL', 'https://service.example.com');
    const { domainRoot, apiRoot } = await load();
    expect(domainRoot).toBe('https://example.com');
    expect(apiRoot).toBe('https://service.example.com');
  });

  it.each(['VITE_DOMAIN_ROOT', 'VITE_SERVER_URL'])('throws when %s is missing', async (name) => {
    vi.stubEnv('VITE_DOMAIN_ROOT', 'https://example.com');
    vi.stubEnv('VITE_SERVER_URL', 'https://service.example.com');
    vi.stubEnv(name, '');
    await expect(load()).rejects.toThrow(name);
  });
});
