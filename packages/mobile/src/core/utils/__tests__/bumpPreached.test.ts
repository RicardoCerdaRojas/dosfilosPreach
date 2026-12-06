import { describe, expect, it } from '@jest/globals';

import type { SermonSummary } from '@/domain/models/sermon.model';
import { bumpPreached } from '../bumpPreached';

const base: SermonSummary = { id: 's1', title: 't', status: 'published', bibleReferences: [], tags: [], hasContent: true, timesPreached: 1, lastPreachedAt: new Date('2026-11-29T15:00:00Z') };
const hoy = new Date('2026-12-06T15:00:00Z');

describe('la caché al registrar y deshacer (T1)', () => {
    it('registrar sube la cuenta y la última predicación; otro sermón no cambia', () => {
        const r = bumpPreached(base, 's1', +1, hoy);
        expect(r.timesPreached).toBe(2);
        expect(r.lastPreachedAt).toEqual(hoy);
        expect(bumpPreached(base, 'otro', +1, hoy)).toBe(base);
        // Un registro con fecha anterior no retrocede la última.
        expect(bumpPreached(base, 's1', +1, new Date('2026-01-01T00:00:00Z')).lastPreachedAt).toEqual(base.lastPreachedAt);
    });

    it('REVISIÓN: deshacer la de hoy con otras antes borra la fecha de hoy (el inicio vuelve a ofrecerlo)', () => {
        const r = bumpPreached(bumpPreached(base, 's1', +1, hoy), 's1', -1, hoy);
        expect(r.timesPreached).toBe(1);
        expect(r.lastPreachedAt).toBeUndefined();
    });

    it('deshacer un registro que no era el último deja la última fecha; sin ninguno, ninguna', () => {
        expect(bumpPreached({ ...base, timesPreached: 2 }, 's1', -1, new Date('2026-10-01T15:00:00Z')).lastPreachedAt).toEqual(base.lastPreachedAt);
        expect(bumpPreached(base, 's1', -1, new Date('2026-10-01T15:00:00Z')).lastPreachedAt).toBeUndefined();
        expect(bumpPreached({ ...base, timesPreached: 0 }, 's1', -1, hoy).timesPreached).toBe(0);
    });
});
