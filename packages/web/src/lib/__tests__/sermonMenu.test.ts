import { describe, it, expect } from 'vitest';
import { sermonMenuGroups, type SermonMenuItemId } from '../sermonMenu';

const TODO = new Set<SermonMenuItemId>(['preach', 'edit', 'publish', 'unpublish', 'archive', 'unarchive', 'newVersion', 'linkProject', 'share', 'viewPublic', 'exportPdf', 'exportDocx', 'delete']);

describe('sermonMenuGroups (fase 2.4)', () => {
    it('borrador: publicar y archivar; nunca desarchivar', () => {
        expect(sermonMenuGroups({ status: 'draft' }, TODO)[1]).toEqual(['publish', 'archive']);
    });

    it('REGRESIÓN: publicado ofrece volver a borrador; archivado ofrece desarchivar', () => {
        expect(sermonMenuGroups({ status: 'published' }, TODO)[1]).toEqual(['unpublish', 'archive']);
        expect(sermonMenuGroups({ status: 'archived' }, TODO)[1]).toEqual(['unarchive']);
    });

    it('solo lo que la pantalla puede hacer, sin grupos vacíos', () => {
        const lista = new Set<SermonMenuItemId>(['publish', 'archive', 'unarchive', 'newVersion', 'delete']);
        expect(sermonMenuGroups({ status: 'archived' }, lista)).toEqual([['unarchive'], ['newVersion'], ['delete']]);
    });

    it('«Ver página pública» solo si está compartido', () => {
        expect(sermonMenuGroups({ status: 'published', isShared: false }, TODO)[3]).toEqual(['share', 'exportPdf', 'exportDocx']);
        expect(sermonMenuGroups({ status: 'published', isShared: true }, TODO)[3]).toContain('viewPublic');
    });

    it('borrar va siempre último y solo', () => {
        const g = sermonMenuGroups({ status: 'draft' }, TODO);
        expect(g.at(-1)).toEqual(['delete']);
    });
});
