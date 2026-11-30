import { describe, it, expect, beforeEach } from 'vitest';
import { SERMON_DRAFT_MAX_AGE_MS, SERMON_DRAFT_MAX_COUNT, SERMON_DRAFT_TAB, clearAllSermonDrafts, clearSermonDraft, loadSermonDraft, saveSermonDraft } from '../sermonDraftStore';

const valores = { title: 'Un título', content: 'Texto.', bibleReferences: ['Juan 3:16'], tags: [], category: null, authorName: null, status: 'draft' as const };

describe('sermonDraftStore', () => {
    beforeEach(() => localStorage.clear());

    it('guarda, lee y borra por usuario y sermón', () => {
        saveSermonDraft('u1', 's1', valores, new Date(1000), 5000);
        expect(loadSermonDraft('u1', 's1', 6000)).toEqual({ values: valores, savedAt: 5000, baseUpdatedAt: 1000, tab: SERMON_DRAFT_TAB });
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
        localStorage.setItem('dosfilos:sermon-draft:v1:u1:s1', JSON.stringify({ values: { title: 1 }, savedAt: Date.now(), baseUpdatedAt: 1 }));
        expect(loadSermonDraft('u1', 's1')).toBeNull();
        localStorage.setItem('dosfilos:sermon-draft:v1:u1:s1', JSON.stringify({ values: { ...valores, status: 'otro' }, savedAt: Date.now(), baseUpdatedAt: 1 }));
        expect(loadSermonDraft('u1', 's1')).toBeNull();
        expect(localStorage.getItem('dosfilos:sermon-draft:v1:u1:s1')).toBeNull();
    });

    it('REGRESIÓN: guardar en otra pestaña no borra el borrador de esta', () => {
        saveSermonDraft('u1', 's1', valores, new Date(0), Date.now(), { tab: 'pestana-B' });
        clearSermonDraft('u1', 's1', 'pestana-A');
        expect(loadSermonDraft('u1', 's1')?.tab).toBe('pestana-B');
        clearSermonDraft('u1', 's1', 'pestana-B');
        expect(loadSermonDraft('u1', 's1')).toBeNull();
    });

    it('como mucho SERMON_DRAFT_MAX_COUNT: se van los más viejos', () => {
        const ahora = Date.now();
        for (let i = 0; i < SERMON_DRAFT_MAX_COUNT + 3; i++) saveSermonDraft('u1', `s${i}`, valores, new Date(0), ahora - 1000 + i);
        expect(localStorage.length).toBe(SERMON_DRAFT_MAX_COUNT);
        expect(loadSermonDraft('u1', 's0')).toBeNull();
        expect(loadSermonDraft('u1', `s${SERMON_DRAFT_MAX_COUNT + 2}`)).not.toBeNull();
    });

    it('al cerrar sesión se borran todos, y nada más', () => {
        localStorage.setItem('otra-cosa', '1');
        saveSermonDraft('u1', 's1', valores, new Date(0));
        saveSermonDraft('u2', 's2', valores, new Date(0));
        clearAllSermonDrafts();
        expect(localStorage.length).toBe(1);
        expect(localStorage.getItem('otra-cosa')).toBe('1');
    });
});
