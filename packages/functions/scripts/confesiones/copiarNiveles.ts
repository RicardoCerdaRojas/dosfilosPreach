/**
 * Copia el nivel doctrinal de Westminster 1647 a las secciones del texto
 * americano que dicen exactamente lo mismo (fase 5a de
 * docs/FASE_CONFESIONES_PD_2026-12.md). Así el etiquetado con el asistente
 * («Tag con LLM», que salta lo ya etiquetado) solo trabaja las secciones que
 * cambiaron, y la aprobación del fundador vale para el texto que aprobó.
 *
 * Se empareja por TEXTO, no por referencia: el 31.3 de 1647 es el 31.2
 * americano. Nunca pisa una sección que ya tenga nivel.
 *
 * ORDEN: después de «Ingest CORE v1» y ANTES de «Tag con LLM». El etiquetado
 * toma toda sección sin nivel; si corre antes, el asistente etiqueta las
 * secciones americanas iguales a 1647 y este script ya no las toca.
 * Copia también `reviewStatus`: la revisión del fundador vale para el mismo
 * texto. Queda en `admin_audit_log` (core_library.copy_doctrine_levels).
 *
 *   npx tsx scripts/confesiones/copiarNiveles.ts              # ensayo: no escribe
 *   npx tsx scripts/confesiones/copiarNiveles.ts --aplicar    # escribe (con OK)
 *
 * Antes de escribir guarda lo que hay en ~/dosfilos-respaldos/copiar-niveles/.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { writeAuditLogAndWait } from '../../src/admin/auditLog';

export const PARES = [
    { origen: 'westminster-confession', destino: 'westminster-confession-american' },
    { origen: 'westminster-larger-catechism', destino: 'westminster-larger-catechism-american' },
] as const;

const NIVELES = new Set(['core', 'distinctive', 'open-evangelical']);

export interface SeccionLeida {
    id: string;
    text?: unknown;
    doctrineLevel?: unknown;
    levelRationale?: unknown;
    reviewStatus?: unknown;
}

export interface Copia {
    destinoId: string;
    origenId: string;
    campos: { doctrineLevel: string; levelRationale: string | null; reviewStatus: string; levelCopiedFrom: string };
}

const normal = (t: unknown) => String(t ?? '').replace(/\s+/g, ' ').trim();

/**
 * Qué copiar: por cada sección de destino sin nivel, la de origen con el mismo
 * texto y un nivel válido. Un texto que aparece dos veces en el origen no se
 * copia (no se sabe de cuál).
 */
export function nivelesACopiar(confesionOrigen: string, origen: readonly SeccionLeida[], destino: readonly SeccionLeida[]): Copia[] {
    const porTexto = new Map<string, SeccionLeida | null>();
    for (const s of origen) {
        const t = normal(s.text);
        if (!t) continue;
        porTexto.set(t, porTexto.has(t) ? null : s);
    }
    const copias: Copia[] = [];
    for (const d of destino) {
        if (d.doctrineLevel) continue;
        const o = porTexto.get(normal(d.text));
        if (!o || !NIVELES.has(String(o.doctrineLevel))) continue;
        copias.push({
            destinoId: d.id,
            origenId: o.id,
            campos: {
                doctrineLevel: String(o.doctrineLevel),
                levelRationale: typeof o.levelRationale === 'string' ? o.levelRationale : null,
                reviewStatus: typeof o.reviewStatus === 'string' ? o.reviewStatus : 'pending-pastoral-review',
                levelCopiedFrom: `${confesionOrigen}/${o.id}`,
            },
        });
    }
    return copias;
}

async function main() {
    const aplicar = process.argv.includes('--aplicar');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const admin = require('firebase-admin') as typeof import('firebase-admin');
    admin.initializeApp({ projectId: 'dosfilosapp' });
    const db = admin.firestore();
    const leer = async (id: string): Promise<SeccionLeida[]> =>
        (await db.collection('confessions').doc(id).collection('sections').get()).docs.map((d) => ({ id: d.id, ...d.data() }));

    console.log(aplicar ? 'APLICANDO' : 'ENSAYO: no se escribe nada (usa --aplicar)');
    const respaldo: Record<string, SeccionLeida[]> = {};
    const plan: Array<{ destino: string; copias: Copia[] }> = [];
    for (const { origen, destino } of PARES) {
        const [o, d] = await Promise.all([leer(origen), leer(destino)]);
        if (!d.length) throw new Error(`${destino} no tiene secciones: falta «Ingest CORE v1»`);
        respaldo[destino] = d;
        const copias = nivelesACopiar(origen, o, d);
        const sinNivel = d.filter((s) => !s.doctrineLevel).length;
        console.log(`${destino}: ${d.length} secciones, ${sinNivel} sin nivel, ${copias.length} se copian de ${origen}; quedan ${sinNivel - copias.length} para etiquetar.`);
        const yaConNivel = d.filter((s) => s.doctrineLevel).length;
        if (yaConNivel) console.warn(`  OJO: ${yaConNivel} secciones de ${destino} ya tienen nivel (¿se corrió «Tag con LLM» antes?): no se tocan.`);
        const quedan = d.filter((s) => !s.doctrineLevel && !copias.some((c) => c.destinoId === s.id)).map((s) => s.id);
        if (quedan.length) console.log(`  para etiquetar: ${quedan.join(', ')}`);
        plan.push({ destino, copias });
    }
    if (!aplicar) return;

    const carpeta = join(homedir(), 'dosfilos-respaldos', 'copiar-niveles');
    mkdirSync(carpeta, { recursive: true });
    const archivo = join(carpeta, `respaldo-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    writeFileSync(archivo, JSON.stringify({ respaldo, plan }, null, 2));
    console.log(`Respaldo: ${archivo}`);

    for (const { destino, copias } of plan) {
        const secciones = db.collection('confessions').doc(destino).collection('sections');
        for (let i = 0; i < copias.length; i += 400) {
            const lote = db.batch();
            for (const c of copias.slice(i, i + 400)) {
                lote.update(secciones.doc(c.destinoId), { ...c.campos, updatedAt: admin.firestore.FieldValue.serverTimestamp() });
            }
            await lote.commit();
        }
        // Leer de vuelta: cuántas quedaron con nivel.
        const conNivel = (await secciones.get()).docs.filter((s) => s.get('doctrineLevel')).length;
        console.log(`${destino}: escritas ${copias.length}; con nivel ahora ${conNivel}.`);
    }
    await writeAuditLogAndWait({
        actorUid: 'script:copiarNiveles',
        action: 'core_library.copy_doctrine_levels',
        details: { respaldo: archivo, copias: plan.map((p) => ({ confessionId: p.destino, secciones: p.copias.map((c) => `${c.destinoId}<-${c.origenId}`) })) },
    });
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
