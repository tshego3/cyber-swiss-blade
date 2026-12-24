import { describe, expect, it } from 'vitest';
import { ADMINISTRATORS, defaultRoleMap, grantsFor, isOwnerScoped, moduleForCollection } from './access';

describe('module access', () => {
  it('maps collections to their module and owner scope', () => {
    expect(moduleForCollection('quotation_quotes')).toBe('quotations');
    expect(moduleForCollection('timesheet_logs')).toBe('timesheet');
    expect(moduleForCollection('unknown')).toBeNull();
    expect(isOwnerScoped('timesheet_logs')).toBe(true);
    expect(isOwnerScoped('quotation_quotes')).toBe(false);
    expect(moduleForCollection('chat_messages')).toBe('chat');
    expect(isOwnerScoped('chat_messages')).toBe(true);
    expect(moduleForCollection('repository_notes')).toBe('repository');
    expect(isOwnerScoped('repository_vibrations')).toBe(true);
    expect(isOwnerScoped('repository_imports')).toBe(true);
  });

  it('gives registered users the timesheet, chat, repository, and finance modules but not quotations by default', () => {
    const full = { view: true, edit: true };
    expect(grantsFor([], defaultRoleMap())).toEqual({ timesheet: full, quotations: { view: false, edit: false }, chat: full, repository: full, tax: full, property: full, calculators: full });
  });

  it('gives administrators everything and treats edit as view', () => {
    const full = { view: true, edit: true };
    expect(grantsFor([ADMINISTRATORS], {})).toEqual({ timesheet: full, quotations: full, chat: full, repository: full, tax: full, property: full, calculators: full });
    expect(grantsFor(['sales'], { quotations: { view: [], edit: ['sales'] } }).quotations).toEqual({ view: true, edit: true });
    expect(grantsFor(['viewers'], { quotations: { view: ['viewers'], edit: [] } }).quotations).toEqual({ view: true, edit: false });
  });
});
