import { collection, deleteDoc, doc, getDoc, getDocs, getFirestore, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { HIGHLIGHT_COLORS, MARK_STYLES, type HighlightColor, type MarkStyle, type SermonAnnotationAnchor } from '@dosfilos/domain';

/** Un resaltado del púlpito, tal como lo guarda la tablet (`type: 'highlight'`). */
export interface SermonMark extends SermonAnnotationAnchor {
    id: string;
    color: HighlightColor;
    style: MarkStyle;
}

/** Lo que el pastor eligió para predicar ESTE sermón (fase 5.3). */
export interface PreachSettings {
    targetMinutes?: number;
    fontSize?: number;
}

const PREFERENCIAS = 'preach-settings';

/**
 * Los resaltados del púlpito en la cuenta (fase 5.4, D4) y las preferencias
 * de predicación por sermón (fase 5.3).
 *
 * Viven en `sermons/{id}/annotations`, la misma subcolección y el mismo
 * formato que la tablet (`AnnotationRepositoryImpl` de mobile): un resaltado
 * hecho en la computadora aparece en la tablet y al revés. Antes la web los
 * guardaba en el navegador, con otro formato: no salían de esa computadora.
 * La tinta de la web sigue en `annotations/main`; las preferencias en
 * `annotations/preach-settings` (la tablet lee solo `type: 'highlight'`, así
 * que no las confunde con marcas).
 */
export class SermonMarksService {
    private ref(sermonId: string) {
        return collection(getFirestore(), 'sermons', sermonId, 'annotations');
    }

    async listMarks(sermonId: string): Promise<SermonMark[]> {
        const snap = await getDocs(this.ref(sermonId));
        return snap.docs
            .map((d): SermonMark | null => {
                const x = d.data() as Record<string, unknown>;
                if (x.type !== 'highlight' || !HIGHLIGHT_COLORS.includes(x.color as HighlightColor)) return null;
                return {
                    id: d.id,
                    sectionSlug: String(x.sectionSlug ?? ''),
                    offset: Number(x.offset ?? 0),
                    length: Number(x.length ?? 0),
                    exact: String(x.exact ?? ''),
                    prefix: String(x.prefix ?? ''),
                    suffix: String(x.suffix ?? ''),
                    color: x.color as HighlightColor,
                    // Ausente = resaltado: es lo único que existía antes del campo.
                    style: MARK_STYLES.includes(x.style as MarkStyle) ? (x.style as MarkStyle) : 'highlight',
                };
            })
            .filter((m): m is SermonMark => m !== null);
    }

    async addMark(sermonId: string, userId: string, anchor: SermonAnnotationAnchor, color: HighlightColor, style: MarkStyle): Promise<SermonMark> {
        const ref = doc(this.ref(sermonId));
        await setDoc(ref, {
            ...anchor,
            type: 'highlight',
            color,
            style,
            userId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            updatedBy: 'web',
        });
        return { ...anchor, id: ref.id, color, style };
    }

    /** Cambia color y trazo de una marca (lo que hace la tablet al marcar encima de otra). */
    async updateMark(sermonId: string, markId: string, color: HighlightColor, style: MarkStyle): Promise<void> {
        await updateDoc(doc(this.ref(sermonId), markId), { color, style, updatedAt: serverTimestamp(), updatedBy: 'web' });
    }

    async removeMark(sermonId: string, markId: string): Promise<void> {
        await deleteDoc(doc(this.ref(sermonId), markId));
    }

    async getPreachSettings(sermonId: string): Promise<PreachSettings> {
        const snap = await getDoc(doc(this.ref(sermonId), PREFERENCIAS));
        if (!snap.exists()) return {};
        const x = snap.data() as Record<string, unknown>;
        const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
        const out: PreachSettings = {};
        const minutos = num(x.targetMinutes);
        const letra = num(x.fontSize);
        if (minutos !== undefined) out.targetMinutes = minutos;
        if (letra !== undefined) out.fontSize = letra;
        return out;
    }

    async savePreachSettings(sermonId: string, settings: PreachSettings): Promise<void> {
        await setDoc(
            doc(this.ref(sermonId), PREFERENCIAS),
            { type: 'preachSettings', ...settings, updatedAt: serverTimestamp(), updatedBy: 'web' },
            { merge: true },
        );
    }
}

export const sermonMarksService = new SermonMarksService();
