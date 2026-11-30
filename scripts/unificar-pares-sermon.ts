/**
 * Unifica los pares «borrador del asistente + copia publicada» (fase 2.2 del
 * módulo de sermones, D2; regla «unificar sin perder» aprobada por el
 * fundador el 2026-11-30). La regla vive en el dominio:
 * `packages/domain/src/services/sermonPairUnification.ts`.
 *
 * Tres modos:
 *   npx tsx scripts/unificar-pares-sermon.ts                          # simulación: solo cuenta, no escribe
 *   npx tsx scripts/unificar-pares-sermon.ts --apply --backup <dir>   # respalda TODO lo que toca y después escribe
 *   npx tsx scripts/unificar-pares-sermon.ts --restore <archivo.json> # vuelve atrás con ese respaldo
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
        /** Cada documento tocado, tal como estaba, con su subcolección `annotations`. */
        docs: { id: string; data: DocumentData; annotations: { id: string; data: DocumentData }[] }[];
        /** Documentos que el script CREÓ (la versión con el texto del estudio). */
        creados: string[];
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
    return { draft, copias, plan };
}

async function aplicar(plan: SermonPairPlan, draftAnot: { id: string; data: DocumentData }[], copiaAnot: { id: string; data: DocumentData }[]) {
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
    for (const a of copiaAnot) batch.delete(ref(plan.deleteCopyId).collection('annotations').doc(a.id));
    batch.delete(ref(plan.deleteCopyId));
    await batch.commit();
}

async function main() {
    const args = process.argv.slice(2);
    if (args[0] === '--restore') return restaurar(args[1]!);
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
                { id: r.draft!.doc.id, data: aJson(r.draft!.raw), annotations: r.draft!.anot.map((a) => ({ id: a.id, data: aJson(a.data) })) },
                ...r.copias.map((c) => ({ id: c.doc.id, data: aJson(c.raw), annotations: c.anot.map((a) => ({ id: a.id, data: aJson(a.data) })) })),
            ],
            creados: r.plan!.preservedDraft ? [r.plan!.preservedDraft.id] : [],
        })),
    };
    writeFileSync(archivo, JSON.stringify(respaldo));
    console.log(`Respaldo: ${archivo}`);

    let hechos = 0;
    for (const r of planes) {
        const ultima = r.copias.find((c) => c.doc.id === r.plan!.deleteCopyId)!;
        await aplicar(r.plan!, r.draft!.anot, ultima.anot);
        hechos++;
    }
    console.log(`Unificados: ${hechos} de ${planes.length}.`);
}

async function restaurar(archivo: string) {
    const r: Respaldo = JSON.parse(readFileSync(archivo, 'utf8'));
    for (const par of r.pares) {
        const batch = db.batch();
        for (const id of par.creados) {
            for (const a of await anotaciones(id)) batch.delete(db.collection(SERMONS).doc(id).collection('annotations').doc(a.id));
            batch.delete(db.collection(SERMONS).doc(id));
        }
        for (const d of par.docs) {
            const ref = db.collection(SERMONS).doc(d.id);
            for (const a of await anotaciones(d.id)) batch.delete(ref.collection('annotations').doc(a.id));
            batch.set(ref, deJson(d.data));
            for (const a of d.annotations) batch.set(ref.collection('annotations').doc(a.id), deJson(a.data));
        }
        await batch.commit();
    }
    console.log(`Restaurados ${r.pares.length} pares desde ${archivo}.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
