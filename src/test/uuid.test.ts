import { afterEach, describe, expect, it, vi } from 'vitest';
import { newUuid } from '../utils/uuid';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('newUuid', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('works on an insecure origin, where crypto.randomUUID is missing', () => {
    // http://<lan-ip>:<port> is not a secure context: browsers drop randomUUID there
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
    const a = newUuid();
    const b = newUuid();
    expect(a).toMatch(V4);
    expect(b).toMatch(V4);
    expect(a).not.toBe(b);
  });

  it('uses crypto.randomUUID when the origin is secure', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    vi.stubGlobal('crypto', { randomUUID: () => id });
    expect(newUuid()).toBe(id);
  });
});
