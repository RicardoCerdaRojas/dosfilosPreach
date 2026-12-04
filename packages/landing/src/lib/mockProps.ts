// Props de la única maqueta que queda (tutores) desde el diccionario. Las
// demás pasaron a capturas reales de la app (fase 5: `Captura.astro`).
import { createT, type Lang } from './i18n';

export function buildMockProps(lang: Lang) {
    const t = createT(lang);
    const tutors = {
        title: t('mocks.tutors.title'),
        active: t('mocks.tutors.active'),
        questionLabel: t('mocks.tutors.questionLabel'),
        questionBefore: t('mocks.tutors.questionBefore'),
        questionRef: t('mocks.tutors.questionRef'),
        questionAfter: t('mocks.tutors.questionAfter'),
        available: t('mocks.tutors.available'),
        routed: t('mocks.tutors.routed'),
        areas: t<string[]>('mocks.tutors.areas'),
    };
    return { tutors };
}
