import { describe, it, expect, vi } from 'vitest';

vi.mock('firebase-functions/v2/firestore', () => ({ onDocumentDeleted: (_o: unknown, f: unknown) => f }));
vi.mock('firebase-admin/firestore', () => ({ getFirestore: vi.fn() }));
vi.mock('../../account/deletionState', () => ({ isAccountBeingPurged: vi.fn() }));

import { seriesCleanupFor } from '../onSermonDeletedCleanup';

describe('seriesCleanupFor (fase 2.6)', () => {
    it('una serie que no lo nombra no cambia', () => {
        expect(seriesCleanupFor({ sermonIds: ['a'], metadata: { plannedSermons: [{ draftId: 'a' }] } }, 'x')).toBeNull();
    });

    it('lo quita de sermonIds y draftIds', () => {
        expect(seriesCleanupFor({ sermonIds: ['a', 'x'], draftIds: ['x'] }, 'x')).toEqual({ sermonIds: ['a'], draftIds: [] });
    });

    it('REGRESIÓN: la perícopa queda libre (antes apuntaba a un sermón borrado)', () => {
        const c = seriesCleanupFor({ metadata: { plannedSermons: [{ title: 'P1', draftId: 'x', draftIds: ['x'] }, { title: 'P2', draftId: 'b' }] } }, 'x');
        expect(c).toEqual({ 'metadata.plannedSermons': [{ title: 'P1', draftIds: [] }, { title: 'P2', draftId: 'b' }] });
    });

    it('si la perícopa tenía otro sermón en draftIds, ese pasa a ser el suyo', () => {
        const c = seriesCleanupFor({ metadata: { plannedSermons: [{ draftId: 'x', draftIds: ['x', 'y'] }] } }, 'x');
        expect(c).toEqual({ 'metadata.plannedSermons': [{ draftId: 'y', draftIds: ['y'] }] });
    });
});
