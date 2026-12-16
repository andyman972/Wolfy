import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('PWA privacy boundaries', () => {
  it('exposes an installable standalone manifest', () => {
    const manifest = JSON.parse(readFileSync(resolve(process.cwd(), 'public/manifest.webmanifest'), 'utf8'));
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(manifest.icons.length).toBeGreaterThan(0);
  });

  it('never caches Supabase REST or auth requests', () => {
    const worker = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8');
    expect(worker).toContain(`url.pathname.startsWith('/rest/')`);
    expect(worker).toContain(`url.pathname.startsWith('/auth/')`);
    expect(worker).toContain(`request.method !== 'GET'`);
  });
});
