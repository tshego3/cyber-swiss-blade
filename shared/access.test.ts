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

  it('gives registered users the timesheet, chat, and repository but not quotations by default', () => {
    expect(grantsFor([], defaultRoleMap())).toEqual({ timesheet: { view: true, edit: true }, quotations: { view: false, edit: false }, chat: { view: true, edit: true }, repository: { view: true, edit: true } });
  });

  it('gives administrators everything and treats edit as view', () => {
    expect(grantsFor([ADMINISTRATORS], {})).toEqual({ timesheet: { view: true, edit: true }, quotations: { view: true, edit: true }, chat: { view: true, edit: true }, repository: { view: true, edit: true } });
    expect(grantsFor(['sales'], { quotations: { view: [], edit: ['sales'] } }).quotations).toEqual({ view: true, edit: true });
    expect(grantsFor(['viewers'], { quotations: { view: ['viewers'], edit: [] } }).quotations).toEqual({ view: true, edit: false });
  });
});
