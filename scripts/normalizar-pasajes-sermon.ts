/**
 * Pasajes de los sermones en la forma única de la app (fase 6.1 del módulo de
 * sermones). «hebreos 12 : 1-3» → «Hebreos 12:1-3», «filemon» → «Filemón»,
 * «Rut 1:1; Rut 2:1» → dos pasajes. Lo que no se reconoce queda como está.
 *
 *   npx tsx scripts/normalizar-pasajes-sermon.ts                 # simula (no escribe)
 *   npx tsx scripts/normalizar-pasajes-sermon.ts --apply --backup <dir>
 *   npx tsx scripts/normalizar-pasajes-sermon.ts --restore <archivo>
 *
 * Solo toca `bibleReferences`, y solo si cambia. Antes de escribir guarda el
 * valor anterior de cada sermón en el respaldo; `--restore` lo devuelve, salvo
 * en los sermones cuyo pasaje se cambió después de la migración.
 * No imprime títulos ni ids: solo conteos y las formas (antes → después).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { normalizeSermonPassages } from '../packages/domain/src/services/sermonPassage';

initializeApp({ credential: applicationDefault(), projectId: 'dosfilosapp' });
const db = getFirestore();
const arg = (n: string) => {
    const i = process.argv.indexOf(n);
    return i === -1 ? null : process.argv[i + 1] ?? '';
};

interface Cambio {
    id: string;
    antes: string[];
    despues: string[];
    aplicado?: boolean;
}

const iguales = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

async function planear(): Promise<{ cambios: Cambio[]; resumen: Record<string, unknown> }> {
    const snap = await db.collection('sermons').get();
    const cambios: Cambio[] = [];
    const formas = new Map<string, string>();
    const sinReconocer = new Map<string, number>();
    let conPasaje = 0;
    let conValoresRaros = 0;
    let asistenteSinPaso = 0;
    for (const d of snap.docs) {
        const wp = d.data().wizardProgress;
        // Para la lista (6.3): un progreso del asistente sin `currentStep` ni
        // `passage` ni `lastSaved` dejaría de ocultarse. Se cuenta, no se toca.
        if (wp && typeof wp === 'object' && wp.currentStep === undefined && wp.passage === undefined && wp.lastSaved === undefined) asistenteSinPaso += 1;
        const crudo: unknown[] = Array.isArray(d.data().bibleReferences) ? d.data().bibleReferences : [];
        // Un valor que no es texto no se sabe tratar: ese sermón no se toca
        // (escribir la lista sin él lo borraría, y el respaldo no lo tendría).
        if (crudo.some((r) => typeof r !== 'string')) {
            conValoresRaros += 1;
            continue;
        }
        const refs = crudo as string[];
        if (refs.length === 0) continue;
        conPasaje += 1;
        const { references, unrecognized } = normalizeSermonPassages(refs);
        for (const u of unrecognized) sinReconocer.set(u, (sinReconocer.get(u) ?? 0) + 1);
        if (!iguales(refs, references)) {
            cambios.push({ id: d.id, antes: refs, despues: references });
            formas.set(refs.join(' | '), references.join(' | '));
        }
    }
    return {
        cambios,
        resumen: {
            sermones: snap.size,
            conPasaje,
            aCambiar: cambios.length,
            saltadosPorValoresQueNoSonTexto: conValoresRaros,
            asistenteSinPaso,
            formas: [...formas].map(([a, b]) => `${a}  →  ${b}`),
            sinReconocer: [...sinReconocer].map(([t, n]) => `${t} (${n})`),
        },
    };
}

async function main() {
    const restaurar = arg('--restore');
    if (restaurar) {
        const archivo = JSON.parse(readFileSync(restaurar, 'utf8')) as { hecho: string; cambios: Cambio[] };
        let devueltos = 0;
        let saltados = 0;
        for (const c of archivo.cambios.filter((x) => x.aplicado)) {
            const ref = db.collection('sermons').doc(c.id);
            const ahora = (await ref.get()).data()?.bibleReferences ?? [];
            // Si el pastor lo cambió después de migrar, no se pisa.
            if (!iguales(ahora, c.despues)) {
                saltados += 1;
                continue;
            }
            await ref.update({ bibleReferences: c.antes });
            devueltos += 1;
        }
        console.log(JSON.stringify({ devueltos, saltadosPorCambiosPosteriores: saltados }, null, 2));
        return;
    }

    const { cambios, resumen } = await planear();
    console.log(JSON.stringify(resumen, null, 2));
    if (!process.argv.includes('--apply')) {
        console.log('Simulación: no se escribió nada.');
        return;
    }
    const dir = arg('--backup');
    if (!dir) throw new Error('--apply necesita --backup <dir>');
    mkdirSync(dir, { recursive: true });
    const archivo = join(dir, `normalizar-pasajes-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    const respaldo = { hecho: new Date().toISOString(), cambios };
    writeFileSync(archivo, JSON.stringify(respaldo, null, 2));
    console.log(`Respaldo: ${archivo}`);
    let hechos = 0;
    for (const c of cambios) {
        await db.collection('sermons').doc(c.id).update({ bibleReferences: c.despues });
        c.aplicado = true;
        hechos += 1;
        writeFileSync(archivo, JSON.stringify(respaldo, null, 2));
    }
    console.log(`Normalizados: ${hechos} de ${cambios.length}.`);
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
