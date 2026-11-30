import { describe, it, expect } from 'vitest';
import { Timestamp } from 'firebase-admin/firestore';
import { SHARE_TOKEN_RE, sharedSermonPayload } from '../getSharedSermon';

describe('sharedSermonPayload — lo que ve quien abre el enlace', () => {
    const doc = {
        userId: 'uid-del-pastor',
        title: 'La oración confiada',
        content: 'Texto.',
        bibleReferences: ['Juan 14:13-14', 7],
        tags: ['oración'],
        category: 'Temático',
        authorName: 'Ricardo',
        createdAt: Timestamp.fromMillis(1000),
        publishedAt: Timestamp.fromMillis(2000),
        isShared: true,
        shareToken: 'tok',
        wizardProgress: { draft: { pastoralSeed: { centralIdea: 'privado' } } },
        preachingHistory: [{ notes: 'nota privada' }],
        fidelityReport: { x: 1 },
        citationManifest: { entries: [] },
    };

    it('REGRESIÓN: solo salen los campos públicos; ni el uid, ni el estudio, ni el historial (revisión 2026-11-30)', () => {
        const p = sharedSermonPayload('s1', doc);
        expect(Object.keys(p).sort()).toEqual(
            ['authorName', 'bibleReferences', 'category', 'content', 'createdAt', 'id', 'publishedAt', 'tags', 'title'],
        );
        expect(JSON.stringify(p)).not.toMatch(/uid-del-pastor|privado|nota privada|tok/);
    });

    it('fechas en milisegundos y listas solo de textos', () => {
        const p = sharedSermonPayload('s1', doc);
        expect(p.createdAt).toBe(1000);
        expect(p.publishedAt).toBe(2000);
        expect(p.bibleReferences).toEqual(['Juan 14:13-14']);
    });

    it('un documento incompleto no rompe ni inventa campos', () => {
        const p = sharedSermonPayload('s2', {});
        expect(p).toEqual({ id: 's2', title: '', content: '', bibleReferences: [], tags: [], createdAt: 0 });
    });
});

describe('SHARE_TOKEN_RE', () => {
    it('acepta un UUID y rechaza lo demás', () => {
        expect(SHARE_TOKEN_RE.test('3f2b8c1e-9a4d-4e2f-b1c3-0d5e6f7a8b9c')).toBe(true);
        for (const t of ['', 'tok-123', '../x', '3f2b8c1e-9a4d-4e2f-b1c3-0d5e6f7a8b9c ', '3f2b8c1e9a4d4e2fb1c30d5e6f7a8b9c']) {
            expect(SHARE_TOKEN_RE.test(t), t).toBe(false);
        }
    });
});
