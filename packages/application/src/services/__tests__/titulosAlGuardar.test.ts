import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SermonEntity, sermonEditableSnapshot } from '@dosfilos/domain';

const repo = vi.hoisted(() => ({ findById: vi.fn(), update: vi.fn(), create: vi.fn() }));
vi.mock('@dosfilos/infrastructure', () => ({
    FirebaseSermonRepository: class {
        findById = repo.findById;
        update = repo.update;
        create = repo.create;
    },
    AnalyticsService: class { static trackSermonCreated = vi.fn(async () => {}); },
}));
vi.mock('firebase/firestore', () => ({ doc: vi.fn(), getDoc: vi.fn(), getFirestore: vi.fn(), setDoc: vi.fn() }));

import { SermonService } from '../SermonService';

const PEGADO = '# Introducción\n\n## Ilustración\n\ntexto\n\n# I. Punto\n\n## Lectura: Esdras 4:6-7';
const PREACH = '## Introducción\n\n### Ilustración\n\ntexto\n\n## I. Punto\n\n### Lectura: Esdras 4:6-7';
const sermon = (over: object = {}) =>
    SermonEntity.create({ id: 's1', userId: 'u1', title: 'La huida', content: 'Antes.', status: 'draft', ...over } as never);

beforeEach(() => {
    Object.values(repo).forEach((f) => f.mockReset());
    repo.update.mockImplementation(async (s: SermonEntity) => s);
    repo.create.mockImplementation(async (s: SermonEntity) => s);
});

describe('D2: lo que se guarda desde la web va en el formato de Preach', () => {
    it('crear en blanco con markdown pegado con `#`: se guarda con `##`/`###`', async () => {
        const s = await new SermonService().createSermon({ userId: 'u1', title: 'La huida', content: PEGADO });
        expect(s.content).toBe(PREACH);
    });

    it('editar y pegar con `#`: se guarda normalizado, también con la fusión del editor', async () => {
        repo.findById.mockResolvedValue(sermon());
        const s = await new SermonService().updateSermon('s1', { content: PEGADO }, { expected: sermonEditableSnapshot(sermon()) });
        expect(s.content).toBe(PREACH);
    });

    it('sin `#`, el texto se guarda tal cual', async () => {
        repo.findById.mockResolvedValue(sermon());
        const s = await new SermonService().updateSermon('s1', { content: '## Uno\n\n### sub\n\n#hashtag' });
        expect(s.content).toBe('## Uno\n\n### sub\n\n#hashtag');
    });

    it('si el pastor no tocó el texto, no se reescribe (solo cambió el título)', async () => {
        repo.findById.mockResolvedValue(sermon({ content: PEGADO }));
        const abierto = sermonEditableSnapshot(sermon({ content: PEGADO }));
        const s = await new SermonService().updateSermon('s1', { title: 'Nuevo título', content: PEGADO }, { expected: abierto });
        expect(s.title).toBe('Nuevo título');
        expect(s.content).toBe(PEGADO);
    });
});
