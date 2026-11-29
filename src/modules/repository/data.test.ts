import { describe, expect, it } from 'vitest';
import type { Entity, Repository } from '../../core/repository';
import { KIND_SPECS, PAGE_SIZE, countText, importMarkerId, pageOf, importAddress, importRecords, importSummary, importedId, isRepositoryKind, matchesSearch, parseServerList, recordText, recordTitle, validateRecord } from './data';
import type { TextRecord } from './types';

function memoryRepository(initial: readonly Entity<TextRecord>[]): Repository<TextRecord> & { readonly saved: string[] } {
  const items = new Map(initial.map((item) => [item.id, item]));
  const saved: string[] = [];
  return {
    collection: 'test',
    saved,
    list: () => Promise.resolve([...items.values()]),
    get: (id) => Promise.resolve(items.get(id)),
    save: (data, id = 'new') => {
      const entity = { ...data, id, updatedAt: '2026-01-01' };
      items.set(id, entity);
      saved.push(id);
      return Promise.resolve(entity);
    },
    remove: (id) => {
      items.delete(id);
      return Promise.resolve();
    },
  };
}

describe('repository data', () => {
  it('keeps one import record for each user', () => {
    expect(importMarkerId('u1')).toBe('import-u1');
  });

  it('knows the three kinds', () => {
    expect(isRepositoryKind('nexuses')).toBe(true);
    expect(isRepositoryKind('other')).toBe(false);
    expect(isRepositoryKind(undefined)).toBe(false);
  });

  it('builds the import address from the server address', () => {
    expect(importAddress('https://rm.example.app', 'notes')).toEqual({ url: 'https://rm.example.app/api/notes/' });
    expect(importAddress('https://rm.example.app/api/', 'vibrations')).toEqual({ url: 'https://rm.example.app/api/vibrations/' });
    expect(importAddress('https://host/base/', 'nexuses')).toEqual({ url: 'https://host/base/api/nexuses/' });
    expect(importAddress('http://localhost:8888', 'notes')).toEqual({ url: 'http://localhost:8888/api/notes/' });
    expect('problem' in importAddress('http://rm.example.app', 'notes')).toBe(true);
    expect('problem' in importAddress('https://user:pass@rm.example.app', 'notes')).toBe(true);
    expect('problem' in importAddress('not a url', 'notes')).toBe(true);
  });

  it('makes one record ID for each server record and user', () => {
    expect(importedId('65a1b2c3d4e5f60718293a4b', 'u1')).toBe('65a1b2c3d4e5f60718293a4b-u1');
    expect(importedId('a-b', 'u1')).toBeNull();
    expect(importedId('x'.repeat(70), 'u1')).toBeNull();
    expect(importedId(42, 'u1')).toBeNull();
  });

  it('maps the server field names and skips incomplete or repeated records', () => {
    const parsed = parseServerList(
      [
        { _id: 'n1', nexuse: 'https://a.example', raw_nexuse: 'A site', __v: 0 },
        { _id: 'n2', nexus: 'https://b.example', raw_nexus: 'B site' },
        { _id: 'n1', nexuse: 'https://a.example', raw_nexuse: 'Again' },
        { _id: 'n3', nexuse: 'https://c.example' },
        'junk',
      ],
      KIND_SPECS.nexuses,
      'u1',
    );
    expect(parsed).toEqual({
      records: [
        { id: 'n1-u1', values: { nexus: 'https://a.example', rawNexus: 'A site' } },
        { id: 'n2-u1', values: { nexus: 'https://b.example', rawNexus: 'B site' } },
      ],
      invalid: 3,
      tooLong: 0,
    });
    expect(parseServerList([{ _id: 'n9', note: 'x'.repeat(100_001) }], KIND_SPECS.notes, 'u1')).toEqual({ records: [], invalid: 0, tooLong: 1 });
    expect(parseServerList({ message: 'error' }, KIND_SPECS.notes, 'u1')).toBeNull();
  });

  it('adds only new records, so a second import makes no copies and deleted records stay deleted', async () => {
    const repository = memoryRepository([{ id: 'n1-u1', updatedAt: '2025-01-01', note: 'Changed here' }]);
    const parsed = parseServerList([{ _id: 'n1', note: 'Old' }, { _id: 'n2', note: 'New' }, { _id: 'n3', note: 'Deleted here' }], KIND_SPECS.notes, 'u1');
    if (!parsed) throw new Error('parse failed');
    const result = await importRecords(repository, parsed, new Set(['n1-u1', 'n3-u1']));
    expect(result).toEqual({ added: 1, kept: 2, invalid: 0, tooLong: 0 });
    expect(repository.saved).toEqual(['n2-u1']);
    expect((await repository.get('n1-u1'))?.note).toBe('Changed here');
    expect(importSummary(result, KIND_SPECS.notes)).toBe('Added 1 note. 2 were already here.');
    expect(importSummary({ added: 0, kept: 0, invalid: 1, tooLong: 2 }, KIND_SPECS.notes)).toBe('Added 0 notes. 1 was not complete and was skipped. 2 were too long and were skipped.');
  });

  it('splits a list into pages of 30 and keeps the page in range', () => {
    const items = Array.from({ length: 65 }, (_, index) => index);
    expect(PAGE_SIZE).toBe(30);
    expect(pageOf(items, 0)).toMatchObject({ index: 0, count: 3, first: 1, last: 30 });
    expect(pageOf(items, 2)).toMatchObject({ index: 2, count: 3, first: 61, last: 65, items: [60, 61, 62, 63, 64] });
    expect(pageOf(items, 9).index).toBe(2);
    expect(pageOf(items, -1).index).toBe(0);
    expect(pageOf([], 0)).toEqual({ items: [], index: 0, count: 1, first: 0, last: 0 });
  });

  it('requires every field and limits the length', () => {
    expect(validateRecord({ trackName: 'Song', artistName: 'Band', albumName: '' }, KIND_SPECS.vibrations)).toBe('Type the album.');
    expect(validateRecord({ note: 'x'.repeat(100_001) }, KIND_SPECS.notes)).not.toBeNull();
    expect(validateRecord({ note: 'ok' }, KIND_SPECS.notes)).toBeNull();
  });

  it('searches every field and builds the title and copy text', () => {
    const track = { trackName: 'Blue in Green', artistName: 'Miles Davis', albumName: 'Kind of Blue' };
    expect(matchesSearch(track, KIND_SPECS.vibrations, 'miles')).toBe(true);
    expect(matchesSearch(track, KIND_SPECS.vibrations, 'coltrane')).toBe(false);
    expect(matchesSearch(track, KIND_SPECS.vibrations, '  ')).toBe(true);
    expect(recordTitle({ note: `First line\nSecond` }, KIND_SPECS.notes)).toBe('First line');
    expect(recordTitle({ note: 'y'.repeat(80) }, KIND_SPECS.notes)).toHaveLength(60);
    expect(countText(1, KIND_SPECS.vibrations)).toBe('1 track');
    expect(countText(2, KIND_SPECS.nexuses)).toBe('2 nexuses');
    expect(recordText(track, KIND_SPECS.vibrations)).toBe('Blue in Green\nMiles Davis\nKind of Blue');
  });
});
