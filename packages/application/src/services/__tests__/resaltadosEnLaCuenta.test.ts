import { describe, it, expect, vi, beforeEach } from 'vitest';

const fs = vi.hoisted(() => ({ getDocs: vi.fn(), setDoc: vi.fn(), deleteDoc: vi.fn(), getDoc: vi.fn(), doc: vi.fn(), collection: vi.fn(), updateDoc: vi.fn() }));
vi.mock('firebase/firestore', () => ({
    getFirestore: vi.fn(),
    collection: fs.collection,
    doc: fs.doc,
    getDocs: fs.getDocs,
    getDoc: fs.getDoc,
    setDoc: fs.setDoc,
    deleteDoc: fs.deleteDoc,
    updateDoc: fs.updateDoc,
    serverTimestamp: () => 'TS',
}));

import { SermonMarksService } from '../SermonMarksService';

const ancla = { sectionSlug: 'intro', offset: 0, length: 4, exact: 'Dios', prefix: '', suffix: ' no' };

beforeEach(() => {
    Object.values(fs).forEach((f) => f.mockReset());
    fs.collection.mockReturnValue('col');
    fs.doc.mockImplementation((_c: unknown, id?: string) => ({ id: id ?? 'nuevo-id' }));
});

describe('resaltados en la cuenta, con el formato de la tablet (fase 5.4, D4)', () => {
    it('lee solo los resaltados (ni tinta, ni glifos, ni preferencias); estilo ausente = resaltado', async () => {
        const docs = [
            { id: 'h1', data: () => ({ ...ancla, type: 'highlight', color: 'green' }) },
            { id: 'h2', data: () => ({ ...ancla, type: 'highlight', color: 'pink', style: 'underline' }) },
            { id: 'main', data: () => ({ snapshotJSON: '{}' }) },
            { id: 'g1', data: () => ({ ...ancla, type: 'glyph', glyph: 'pause', color: 'yellow' }) },
            { id: 'i1', data: () => ({ type: 'ink', color: 'blue' }) },
            { id: 'preach-settings', data: () => ({ type: 'preachSettings', fontSize: 30 }) },
            { id: 'malo', data: () => ({ ...ancla, type: 'highlight', color: 'violeta' }) },
        ];
        fs.getDocs.mockResolvedValue({ docs });
        const marcas = await new SermonMarksService().listMarks('s1');
        expect(marcas.map((x) => [x.id, x.color, x.style])).toEqual([['h1', 'green', 'highlight'], ['h2', 'pink', 'underline']]);
    });

    it('escribe como la tablet: type highlight, dueño, updatedBy web', async () => {
        const m = await new SermonMarksService().addMark('s1', 'u1', ancla, 'yellow', 'highlight');
        expect(fs.setDoc).toHaveBeenCalledWith({ id: 'nuevo-id' }, expect.objectContaining({ ...ancla, type: 'highlight', color: 'yellow', style: 'highlight', userId: 'u1', updatedBy: 'web' }));
        expect(m.id).toBe('nuevo-id');
    });

    it('preferencias por sermón: se leen y se mezclan al guardar', async () => {
        fs.getDoc.mockResolvedValue({ exists: () => true, data: () => ({ type: 'preachSettings', targetMinutes: 45, fontSize: 'x' }) });
        expect(await new SermonMarksService().getPreachSettings('s1')).toEqual({ targetMinutes: 45 });
        await new SermonMarksService().savePreachSettings('s1', { fontSize: 30 });
        expect(fs.doc).toHaveBeenCalledWith('col', 'preach-settings');
        expect(fs.setDoc).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ type: 'preachSettings', fontSize: 30 }), { merge: true });
    });

    it('marcar encima cambia color y trazo de la existente, como la tablet', async () => {
        await new SermonMarksService().updateMark('s1', 'h1', 'blue', 'underline');
        expect(fs.updateDoc).toHaveBeenCalledWith({ id: 'h1' }, expect.objectContaining({ color: 'blue', style: 'underline', updatedBy: 'web' }));
    });
});

