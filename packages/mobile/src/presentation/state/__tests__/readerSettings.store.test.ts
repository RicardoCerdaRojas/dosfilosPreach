import { beforeEach, describe, expect, it } from '@jest/globals';
import { useReaderSettingsStore } from '../readerSettings.store';

describe('ajustes del lector', () => {
    beforeEach(() => {
        useReaderSettingsStore.setState({ senseLines: false, gazeLine: false });
    });

    it('colometría y línea de mirada se excluyen: encender una apaga la otra', () => {
        const s = useReaderSettingsStore.getState();
        s.setGazeLine(true);
        s.setSenseLines(true);
        expect(useReaderSettingsStore.getState()).toMatchObject({ senseLines: true, gazeLine: false });
        useReaderSettingsStore.getState().setGazeLine(true);
        expect(useReaderSettingsStore.getState()).toMatchObject({ senseLines: false, gazeLine: true });
    });

    it('migración v0 → v1: el tablero apagado sigue apagado', () => {
        const migrate = useReaderSettingsStore.persist.getOptions().migrate!;
        expect(migrate({ instrumentPanel: false }, 0)).toMatchObject({ panelMode: 'off' });
        expect(migrate({ instrumentPanel: true }, 0)).toMatchObject({ panelMode: 'full' });
    });

    it('migración → v2: la lectura guardada en la RVR1960 sigue en la 1909, en el mismo lugar', () => {
        const migrate = useReaderSettingsStore.persist.getOptions().migrate!;
        const lastRead = { versionId: 'rvr1960', bookId: 'jn', chapter: 2 };
        expect(migrate({ lastRead }, 1)).toMatchObject({ lastRead: { versionId: 'rv1909', bookId: 'jn', chapter: 2 } });
        // Desde v0 pasan las dos migraciones.
        expect(migrate({ instrumentPanel: false, lastRead }, 0)).toMatchObject({ panelMode: 'off', lastRead: { versionId: 'rv1909' } });
        expect(migrate({ lastRead: { ...lastRead, versionId: 'asv' } }, 1)).toMatchObject({ lastRead: { versionId: 'asv' } });
        expect(migrate({ lastRead: null }, 1)).toMatchObject({ lastRead: null });
        expect(useReaderSettingsStore.persist.getOptions().version).toBe(2);
    });
});
