/**
 * Corrige los textos de los planes en producción (relanzamiento, fase 5).
 *
 *   npx tsx scripts/billing/corregir-textos-de-planes.ts            # simula y muestra el cambio
 *   npx tsx scripts/billing/corregir-textos-de-planes.ts --apply    # escribe y relee
 *
 * Leído el 2026-12-03 (solo lectura, con OK del fundador):
 *   - `plan_translations/{pro,team}` dicen «Asistente de sermones con IA» /
 *     «AI-powered sermon assistant» (D8: no se nombra «IA»).
 *   - `plans/pro` y su traducción dicen «tutores Greek/Hebrew».
 *   - `plans/team` promete «Multi-usuario», que no existe en el producto.
 *   - `plans/pro.highlightText` es «Más Popular» sin pagos que lo respalden.
 *   - `plans/free` sigue activo y público: no hay plan gratuito.
 *
 * Solo cambia textos exactos (si un texto ya no es el leído, no lo toca) y
 * `plans/free.isPublic`. Precios, límites e ids de Stripe no se tocan.
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const aplicar = process.argv.includes('--apply');

/** Texto exacto leído → texto nuevo. Se aplica en cualquier lugar del documento. */
export const REEMPLAZOS: ReadonlyArray<readonly [string, string]> = [
    ['Asistente de sermones con IA', 'Asistente de investigación, estructuración de ideas y revisión'],
    ['AI-powered sermon assistant', 'Research, idea-structuring and review assistant'],
    ['Para pastores que predican regularmente. Tutores Greek/Hebrew incluidos.', 'Para pastores que predican cada semana. Incluye los tutores de griego y hebreo.'],
    ['For pastors who preach regularly. Greek/Hebrew tutors included.', 'For pastors who preach every week. Greek and Hebrew tutors included.'],
    ['Para pastores que predican regularmente. Incluye tutores Greek/Hebrew.', 'Para pastores que predican cada semana. Incluye los tutores de griego y hebreo.'],
    ['Para equipos pastorales e iglesias. Multi-usuario.', 'Para quien estudia mucho: más libros, más estudios y consultas sin límite.'],
    ['For pastoral teams and churches. Multi-user.', 'For heavy study: more books, more studies and unlimited queries.'],
    ['Más Popular', 'Recomendado'],
];

export function reemplazar(valor: unknown, cambios: string[], ruta = ''): unknown {
    if (typeof valor === 'string') {
        for (const [viejo, nuevo] of REEMPLAZOS) {
            if (valor === viejo) {
                cambios.push(`${ruta}: «${viejo}» → «${nuevo}»`);
                return nuevo;
            }
        }
        return valor;
    }
    if (Array.isArray(valor)) return valor.map((v, i) => reemplazar(v, cambios, `${ruta}[${i}]`));
    if (valor && typeof valor === 'object' && !(valor as { toDate?: unknown }).toDate) {
        return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, reemplazar(v, cambios, ruta ? `${ruta}.${k}` : k)]));
    }
    return valor;
}

async function main() {
    initializeApp({ credential: applicationDefault(), projectId: 'dosfilosapp' });
    const db = getFirestore();
    const docs = [
        ...(await db.collection('plans').get()).docs,
        ...(await db.collection('plan_translations').get()).docs,
    ];
    let pendientes = 0;
    for (const doc of docs) {
        const cambios: string[] = [];
        const datos = doc.data();
        const campos: Record<string, unknown> = {};
        for (const campo of ['description', 'highlightText', 'translations', 'name']) {
            if (!(campo in datos)) continue;
            const nuevo = reemplazar(datos[campo], cambios, campo);
            if (JSON.stringify(nuevo) !== JSON.stringify(datos[campo])) campos[campo] = nuevo;
        }
        if (doc.ref.path === 'plans/free' && datos.isPublic !== false) {
            campos.isPublic = false;
            cambios.push('isPublic: true → false');
        }
        if (cambios.length === 0) continue;
        pendientes++;
        console.log(`\n${doc.ref.path}`);
        for (const c of cambios) console.log(`  ${c}`);
        if (!aplicar) continue;
        await doc.ref.update(campos);
        const releido = (await doc.ref.get()).data()!;
        for (const [k, v] of Object.entries(campos)) {
            if (JSON.stringify(releido[k]) !== JSON.stringify(v)) throw new Error(`${doc.ref.path}.${k} no quedó como se escribió`);
        }
        console.log('  ✓ escrito y releído');
    }
    console.log(`\n${pendientes} documento(s) ${aplicar ? 'corregidos' : 'por corregir (simulación; usa --apply)'}`);
}

if (process.argv[1]?.endsWith('corregir-textos-de-planes.ts')) {
    main().catch((e) => {
        console.error(e);
        process.exit(1);
    });
}
