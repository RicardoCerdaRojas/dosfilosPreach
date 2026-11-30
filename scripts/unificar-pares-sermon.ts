/**
 * Unifica los pares «borrador del asistente + copia publicada» (fase 2.2 del
 * módulo de sermones, D2; regla «unificar sin perder» aprobada por el
 * fundador el 2026-11-30). La regla vive en el dominio:
 * `packages/domain/src/services/sermonPairUnification.ts`.
 *
 * Tres modos:
 *   npx tsx scripts/unificar-pares-sermon.ts                          # simulación: solo cuenta, no escribe
 *   npx tsx scripts/unificar-pares-sermon.ts --apply --backup <dir>   # respalda TODO lo que toca y después escribe
 *   npx tsx scripts/unificar-pares-sermon.ts --restore <archivo.json> # vuelve atrás los pares aplicados (no los que el pastor cambió después; --force sí)
 *
 * Requiere `gcloud auth application-default login`. Escribe en PRODUCCIÓN:
 * solo con el OK explícito del fundador. No imprime textos ni títulos.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { FieldValue, getFirestore, Timestamp, type DocumentData } from 'firebase-admin/firestore';
import { planSermonPairUnification, type PairSermonDoc, type SermonPairPlan } from '../packages/domain/src/services/sermonPairUnification';

initializeApp({ credential: applicationDefault(), projectId: 'dosfilosapp' });
const db = getFirestore();
const SERMONS = 'sermons';

// ── Fechas: Firestore → Date para planear; JSON con marca para respaldar ──
const aDate = (v: any): any => {
    if (v instanceof Timestamp) return v.toDate();
    if (Array.isArray(v)) return v.map(aDate);
    if (v && typeof v === 'object' && v.constructor === Object) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, aDate(x)]));
    return v;
};
const aJson = (v: any): any => {
    if (v instanceof Timestamp) return { __ts: v.toMillis() };
    if (v instanceof Date) return { __ts: v.getTime() };
    if (Array.isArray(v)) return v.map(aJson);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, aJson(x)]));
    return v;
};
const deJson = (v: any): any => {
    if (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 1 && typeof v.__ts === 'number') return Timestamp.fromMillis(v.__ts);
    if (Array.isArray(v)) return v.map(deJson);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deJson(x)]));
    return v;
};

interface Respaldo {
    hecho: string;
    pares: {
        draftId: string;
        /** Cada documento tocado (sermones y series), tal como estaba, con su subcolección `annotations`. */
        docs: { col: string; id: string; data: DocumentData; annotations: { id: string; data: DocumentData }[] }[];
        /** Documentos que el script CREÓ (la versión con el texto del estudio). */
        creados: string[];
        /** Se escribió en producción (si `--apply` se corta a mitad, solo estos se restauran). */
        aplicado?: boolean;
    }[];
}

async function anotaciones(id: string) {
    const snap = await db.collection(SERMONS).doc(id).collection('annotations').get();
    return snap.docs.map((d) => ({ id: d.id, data: d.data() }));
}

async function cargarPares() {
    const snap = await db.collection(SERMONS).where('sourceSermonId', '!=', null).get();
    const copiasDe = new Map<string, string[]>();
    for (const d of snap.docs) {
        const src = d.get('sourceSermonId');
        if (typeof src !== 'string' || !src) continue;
        copiasDe.set(src, [...(copiasDe.get(src) ?? []), d.id]);
    }
    return copiasDe;
}

async function planear(draftId: string, copyIds: string[], now: Date) {
    const leer = async (id: string) => {
        const s = await db.collection(SERMONS).doc(id).get();
        if (!s.exists) return null;
        const anot = await anotaciones(id);
        return { raw: s.data()!, anot, doc: { id, data: aDate(s.data()!), annotations: anot.length } as PairSermonDoc };
    };
    const draft = await leer(draftId);
    if (!draft) return { draft: null, copias: [], plan: null };
    const copias = (await Promise.all(copyIds.map(leer))).filter((c): c is NonNullable<typeof c> => !!c);
    const plan = planSermonPairUnification(draft.doc, copias.map((c) => c.doc), { now, newId: randomUUID });
    // Lo que apunta a la copia que se BORRA pasa a apuntar al borrador (revisión
    // adversarial): versiones hechas desde la copia y series que la nombran.
    // Si no, el disparador de borrado soltaría la perícopa del plan.
    const borrada = plan.deleteCopyId;
    const versiones = (await db.collection(SERMONS).where('versionOf', '==', borrada).get()).docs;
    const series = (await db.collection('series').where('userId', '==', draft.raw.userId).get()).docs
        .filter((d) => JSON.stringify(d.data()).includes(`"${borrada}"`));
    return { draft, copias, plan, versiones, series };
}

/** Cambia `de` por `a` en las referencias de una serie (listas y perícopas del plan). */
function serieRedirigida(serie: DocumentData, de: string, a: string): DocumentData {
    const cambia = (l: unknown) => (Array.isArray(l) ? [...new Set(l.map((x) => (x === de ? a : x)))] : l);
    const cambios: DocumentData = {};
    for (const k of ['sermonIds', 'draftIds']) if (Array.isArray(serie[k]) && serie[k].includes(de)) cambios[k] = cambia(serie[k]);
    const plan = serie.metadata?.plannedSermons;
    if (Array.isArray(plan) && JSON.stringify(plan).includes(`"${de}"`)) {
        cambios['metadata.plannedSermons'] = plan.map((p: DocumentData) => ({
            ...p,
            ...(p.draftId === de ? { draftId: a } : {}),
            ...(Array.isArray(p.draftIds) ? { draftIds: cambia(p.draftIds) } : {}),
        }));
    }
    return cambios;
}

async function aplicar(
    plan: SermonPairPlan,
    draftAnot: { id: string; data: DocumentData }[],
    copiaAnot: { id: string; data: DocumentData }[],
    versiones: FirebaseFirestore.QueryDocumentSnapshot[],
    series: FirebaseFirestore.QueryDocumentSnapshot[],
) {
    const batch = db.batch();
    const ref = (id: string) => db.collection(SERMONS).doc(id);
    if (plan.preservedDraft) {
        batch.set(ref(plan.preservedDraft.id), plan.preservedDraft.data);
        if (plan.preservedDraft.takesDraftAnnotations) {
            for (const a of draftAnot) {
                batch.set(ref(plan.preservedDraft.id).collection('annotations').doc(a.id), a.data);
                batch.delete(ref(plan.draftId).collection('annotations').doc(a.id));
            }
        }
    }
    if (plan.annotationsFromCopy) {
        for (const a of copiaAnot) batch.set(ref(plan.draftId).collection('annotations').doc(a.id), a.data);
    }
    batch.update(ref(plan.draftId), {
        ...plan.survivorSet,
        ...Object.fromEntries(plan.survivorDelete.map((k) => [k, FieldValue.delete()])),
    });
    for (const c of plan.archivedCopies) {
        batch.update(ref(c.id), { ...c.set, ...Object.fromEntries(c.delete.map((k) => [k, FieldValue.delete()])) });
    }
    for (const v of versiones) batch.update(v.ref, { versionOf: plan.draftId });
    for (const se of series) {
        const cambios = serieRedirigida(se.data(), plan.deleteCopyId, plan.draftId);
        if (Object.keys(cambios).length) batch.update(se.ref, cambios);
    }
    for (const a of copiaAnot) batch.delete(ref(plan.deleteCopyId).collection('annotations').doc(a.id));
    batch.delete(ref(plan.deleteCopyId));
    await batch.commit();
}

async function main() {
    const args = process.argv.slice(2);
    if (args[0] === '--restore') return restaurar(args[1]!, args.includes('--force'));
    const apply = args.includes('--apply');
    const dirRespaldo = args[args.indexOf('--backup') + 1];
    if (apply && (!args.includes('--backup') || !dirRespaldo)) throw new Error('--apply exige --backup <dir>');

    const now = new Date();
    const pares = await cargarPares();
    const cuenta: Record<string, number> = {};
    const inc = (k: string) => { cuenta[k] = (cuenta[k] ?? 0) + 1; };
    const planes: Awaited<ReturnType<typeof planear>>[] = [];
    for (const [draftId, copyIds] of pares) {
        const r = await planear(draftId, copyIds, now);
        if (!r.plan) { inc('borradorInexistente'); continue; }
        inc('pares');
        if (r.plan.blockers.length) { r.plan.blockers.forEach((b) => inc(`BLOQUEADO: ${b}`)); continue; }
        if (r.plan.preservedDraft) inc('conVersiónDelTextoDelEstudio');
        if (r.plan.annotationsFromCopy) inc('anotacionesMudadas');
        if (r.versiones!.length) inc('versionesRedirigidas');
        if (r.series!.length) inc('seriesRedirigidas');
        inc(`estadoFinal:${r.plan.survivorSet.status}`);
        cuenta.copiasArchivadas = (cuenta.copiasArchivadas ?? 0) + r.plan.archivedCopies.length;
        planes.push(r);
    }
    console.log(JSON.stringify(cuenta, null, 2));
    if (!apply) { console.log('Simulación: no se escribió nada.'); return; }

    // Respaldo COMPLETO antes de la primera escritura.
    mkdirSync(dirRespaldo!, { recursive: true });
    const archivo = join(dirRespaldo!, `unificar-pares-${now.toISOString().replace(/[:.]/g, '-')}.json`);
    const respaldo: Respaldo = {
        hecho: now.toISOString(),
        pares: planes.map((r) => ({
            draftId: r.plan!.draftId,
            docs: [
                { col: SERMONS, id: r.draft!.doc.id, data: aJson(r.draft!.raw), annotations: r.draft!.anot.map((a) => ({ id: a.id, data: aJson(a.data) })) },
                ...r.copias.map((c) => ({ col: SERMONS, id: c.doc.id, data: aJson(c.raw), annotations: c.anot.map((a) => ({ id: a.id, data: aJson(a.data) })) })),
                ...r.versiones!.map((v) => ({ col: SERMONS, id: v.id, data: aJson(v.data()), annotations: [] })),
                ...r.series!.map((se) => ({ col: 'series', id: se.id, data: aJson(se.data()), annotations: [] })),
            ],
            creados: r.plan!.preservedDraft ? [r.plan!.preservedDraft.id] : [],
        })),
    };
    writeFileSync(archivo, JSON.stringify(respaldo));
    console.log(`Respaldo: ${archivo}`);

    let hechos = 0;
    for (const [i, r] of planes.entries()) {
        const ultima = r.copias.find((c) => c.doc.id === r.plan!.deleteCopyId)!;
        await aplicar(r.plan!, r.draft!.anot, ultima.anot, r.versiones!, r.series!);
        respaldo.pares[i]!.aplicado = true;
        writeFileSync(archivo, JSON.stringify(respaldo));
        hechos++;
    }
    console.log(`Unificados: ${hechos} de ${planes.length}.`);
}

/**
 * Vuelve atrás los pares APLICADOS. Un par que el pastor cambió después de la
 * migración (algún documento con `updatedAt` posterior) no se toca, para no
 * pisar su trabajo: se lista y se decide a mano (`--force` lo restaura igual).
 */
async function restaurar(archivo: string, force: boolean) {
    const r: Respaldo = JSON.parse(readFileSync(archivo, 'utf8'));
    const hecho = new Date(r.hecho).getTime();
    let restaurados = 0;
    const saltados: string[] = [];
    for (const par of r.pares) {
        if (par.aplicado === false || par.aplicado === undefined) continue;
        const ids = [...par.docs.filter((d) => d.col === SERMONS).map((d) => d.id), ...par.creados];
        const tocadoDespues = (
            await Promise.all(ids.map(async (id) => {
                const s = await db.collection(SERMONS).doc(id).get();
                const u = s.get('updatedAt');
                return s.exists && u instanceof Timestamp && u.toMillis() > hecho + 60_000;
            }))
        ).some(Boolean);
        if (tocadoDespues && !force) { saltados.push(par.draftId); continue; }
        const batch = db.batch();
        for (const id of par.creados) {
            for (const a of await anotaciones(id)) batch.delete(db.collection(SERMONS).doc(id).collection('annotations').doc(a.id));
            batch.delete(db.collection(SERMONS).doc(id));
        }
        for (const d of par.docs) {
            const ref = db.collection(d.col ?? SERMONS).doc(d.id);
            if ((d.col ?? SERMONS) === SERMONS) for (const a of await anotaciones(d.id)) batch.delete(ref.collection('annotations').doc(a.id));
            batch.set(ref, deJson(d.data));
            for (const a of d.annotations) batch.set(ref.collection('annotations').doc(a.id), deJson(a.data));
        }
        await batch.commit();
        restaurados++;
    }
    console.log(`Restaurados ${restaurados} pares desde ${archivo}.`);
    if (saltados.length) console.log(`Sin tocar (cambiados después de la migración; usar --force): ${saltados.length}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
