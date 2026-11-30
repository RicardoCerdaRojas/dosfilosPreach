import { describe, it, expect, beforeEach } from 'vitest';
import { SERMON_DRAFT_MAX_AGE_MS, clearSermonDraft, loadSermonDraft, saveSermonDraft } from '../sermonDraftStore';

const valores = { title: 'Un título', content: 'Texto.', bibleReferences: ['Juan 3:16'], tags: [], category: null, authorName: null, status: 'draft' as const };

describe('sermonDraftStore', () => {
    beforeEach(() => localStorage.clear());

    it('guarda, lee y borra por usuario y sermón', () => {
        saveSermonDraft('u1', 's1', valores, new Date(1000), 5000);
        expect(loadSermonDraft('u1', 's1', 6000)).toEqual({ values: valores, savedAt: 5000, baseUpdatedAt: 1000 });
        expect(loadSermonDraft('u2', 's1', 6000)).toBeNull();
        expect(loadSermonDraft('u1', 's2', 6000)).toBeNull();
        clearSermonDraft('u1', 's1');
        expect(loadSermonDraft('u1', 's1', 6000)).toBeNull();
    });

    it('uno de hace más de un mes no se ofrece y se borra', () => {
        saveSermonDraft('u1', 's1', valores, new Date(0), 0);
        expect(loadSermonDraft('u1', 's1', SERMON_DRAFT_MAX_AGE_MS + 1)).toBeNull();
        expect(localStorage.length).toBe(0);
    });

    it('uno roto o con otra forma se descarta sin romper', () => {
        localStorage.setItem('dosfilos:sermon-draft:v1:u1:s1', '{no es json');
        expect(loadSermonDraft('u1', 's1')).toBeNull();
        localStorage.setItem('dosfilos:sermon-draft:v1:u1:s1', JSON.stringify({ values: { title: 1 }, savedAt: 1, baseUpdatedAt: 1 }));
        expect(loadSermonDraft('u1', 's1')).toBeNull();
        expect(localStorage.getItem('dosfilos:sermon-draft:v1:u1:s1')).toBeNull();
    });
});
