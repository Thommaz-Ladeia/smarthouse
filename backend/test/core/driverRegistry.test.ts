import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { DriverRegistry } from '../../src/core/driverRegistry';
import { defineDriver } from '../../src/core/types';

const fake = defineDriver({
  type: 'fake-lamp',
  label: 'Lâmpada Fake',
  category: 'light',
  configSchema: z.object({}),
  capabilities: [],
});

describe('DriverRegistry', () => {
  it('registra e recupera drivers', () => {
    const r = new DriverRegistry();
    r.register(fake);
    expect(r.get('fake-lamp')).toBe(fake);
    expect(r.list()).toEqual([fake]);
  });

  it('tipo duplicado lança', () => {
    const r = new DriverRegistry();
    r.register(fake);
    expect(() => r.register(fake)).toThrow(/fake-lamp/);
  });
});
