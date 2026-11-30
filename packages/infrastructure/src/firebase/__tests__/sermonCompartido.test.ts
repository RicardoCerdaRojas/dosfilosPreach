import { describe, it, expect, vi } from 'vitest';

const callable = vi.hoisted(() => vi.fn());
vi.mock('firebase/functions', () => ({ getFunctions: vi.fn(), httpsCallable: () => callable }));

import { FirebaseSermonRepository, SHARED_SERMON_OWNER, sharedSermonFromPayload } from '../FirebaseSermonRepository';

const TOKEN = '5aa96c35-c4c7-4746-8b48-b185d9d54275';
// La forma exacta que devuelve `getSharedSermon` (functions/src/sermon/getSharedSermon.ts).
const payload = {
    id: 'cf3f936f',
    title: 'Una respuesta ante la oposición y el desánimo',
    content: 'En Jer 35 se cuenta…',
    bibleReferences: ['Jeremías 35:1-19'],
    tags: [],
    authorName: 'Ricardo Cerda',
    createdAt: Date.UTC(2026, 10, 30),
    publishedAt: Date.UTC(2026, 10, 30, 12),
};

describe('enlace compartido → sermón (fundador, 2026-11-30)', () => {
    it('REGRESIÓN: el payload real arma la entidad sin error («El sermón debe tener un usuario asociado»)', async () => {
        callable.mockResolvedValue({ data: { sermon: payload } });
        const s = await new FirebaseSermonRepository().findByShareToken(TOKEN);
        expect(s).not.toBeNull();
        expect(s!.title).toBe(payload.title);
        expect(s!.content).toBe(payload.content);
        expect(s!.authorName).toBe('Ricardo Cerda');
        expect(s!.publishedAt?.getTime()).toBe(payload.publishedAt);
        expect(s!.userId).toBe(SHARED_SERMON_OWNER);
        expect(callable).toHaveBeenCalledWith({ token: TOKEN });
    });

    it('sin texto, sin autor ni fecha de publicación tampoco rompe', () => {
        const s = sharedSermonFromPayload({ id: 'x', title: 'Un título largo', content: '', bibleReferences: [], tags: [], createdAt: 0 }, TOKEN);
        expect(s.content).toBe('');
        expect(s.publishedAt).toBeUndefined();
    });

    it('no encontrado → null', async () => {
        callable.mockResolvedValue({ data: { sermon: null } });
        expect(await new FirebaseSermonRepository().findByShareToken(TOKEN)).toBeNull();
    });
});
