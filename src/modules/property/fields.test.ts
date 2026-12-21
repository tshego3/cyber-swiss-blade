import { describe, expect, it } from 'vitest';
import { FIELD_GROUPS, PROPERTY_ADVANCED, PROPERTY_BASIC, isFlag } from './fields';
import { PROPERTY_SHAPE, SETUP_SHAPE } from './types';

describe('setup fields', () => {
  it('gives every setup variable exactly one field', () => {
    const keys = FIELD_GROUPS.flatMap((group) => [...group.fields.map((item) => (isFlag(item) ? item.flag : item.key)), ...(group.bands ?? []).map((band) => band.key)]);
    expect([...keys, 'properties'].sort()).toEqual(Object.keys(SETUP_SHAPE).sort());
  });

  it('gives every property variable exactly one field', () => {
    const keys = [...PROPERTY_BASIC, ...PROPERTY_ADVANCED].map((item) => ('pkey' in item ? item.pkey : 'pflag' in item ? item.pflag : item.month));
    expect([...keys, 'id', 'name', 'status'].sort()).toEqual(Object.keys(PROPERTY_SHAPE).sort());
  });
});
