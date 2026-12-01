/**
 * D3 (fase 6.5 del módulo de sermones): la categoría de valores fijos se
 * quita y su valor pasa a etiqueta («adoracion» → «Adoración»; «otro» se
 * descarta). Medido en producción (2026-11-30): 13 sermones con categoría.
 *
 *   npx tsx scripts/categoria-a-etiqueta.ts                 # simula (no escribe)
 *   npx tsx scripts/categoria-a-etiqueta.ts --apply --backup <dir>
 *   npx tsx scripts/categoria-a-etiqueta.ts --restore <archivo>
 *
 * Escribe `tags` (sin repetir) y borra `category`. El respaldo guarda los dos
 * valores anteriores; `--restore` los devuelve salvo donde cambiaron después.
 * No imprime títulos ni ids.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { legacyCategoryTag } from '../packages/domain/src/services/sermonPassage';

initializeApp({ credential: applicationDefault(), projectId: 'dosfilosapp' });
const db = getFirestore();
const arg = (n: string) => {
    const i = process.argv.indexOf(n);
    return i === -1 ? null : process.argv[i + 1] ?? '';
};
interface Cambio { id: string; category: string; tagsAntes: string[]; tagsDespues: string[]; aplicado?: boolean }
const iguales = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

async function main() {
    const restaurar = arg('--restore');
    if (restaurar) {
        const archivo = JSON.parse(readFileSync(restaurar, 'utf8')) as { cambios: Cambio[] };
        let devueltos = 0;
        let saltados = 0;
        for (const c of archivo.cambios.filter((x) => x.aplicado)) {
            const ref = db.collection('sermons').doc(c.id);
            const d = (await ref.get()).data() ?? {};
            if (d.category || !iguales(d.tags ?? [], c.tagsDespues)) {
                saltados += 1;
                continue;
            }
            await ref.update({ category: c.category, tags: c.tagsAntes });
            devueltos += 1;
        }
        console.log(JSON.stringify({ devueltos, saltadosPorCambiosPosteriores: saltados }, null, 2));
        return;
    }
    const snap = await db.collection('sermons').get();
    const cambios: Cambio[] = [];
    const valores = new Map<string, number>();
    for (const d of snap.docs) {
        const x = d.data();
        if (typeof x.category !== 'string' || !x.category.trim()) continue;
        const tags: string[] = Array.isArray(x.tags) ? x.tags : [];
        const tag = legacyCategoryTag(x.category);
        // Sin distinguir mayúsculas: «adoración» ya puesta vale por «Adoración».
        const yaEsta = !!tag && tags.some((t) => typeof t === 'string' && t.toLocaleLowerCase('es') === tag.toLocaleLowerCase('es'));
        const despues = tag && !yaEsta ? [...tags, tag] : tags;
        valores.set(`${x.category} → ${tag ?? '(se descarta)'}`, (valores.get(`${x.category} → ${tag ?? '(se descarta)'}`) ?? 0) + 1);
        cambios.push({ id: d.id, category: x.category, tagsAntes: tags, tagsDespues: despues });
    }
    console.log(JSON.stringify({ conCategoria: cambios.length, valores: [...valores].map(([k, n]) => `${k} (${n})`) }, null, 2));
    if (!process.argv.includes('--apply')) {
        console.log('Simulación: no se escribió nada.');
        return;
    }
    const dir = arg('--backup');
    if (!dir) throw new Error('--apply necesita --backup <dir>');
    mkdirSync(dir, { recursive: true });
    const archivo = join(dir, `categoria-a-etiqueta-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    const respaldo = { hecho: new Date().toISOString(), cambios };
    writeFileSync(archivo, JSON.stringify(respaldo, null, 2));
    console.log(`Respaldo: ${archivo}`);
    for (const c of cambios) {
        await db.collection('sermons').doc(c.id).update({ tags: c.tagsDespues, category: FieldValue.delete() });
        c.aplicado = true;
        writeFileSync(archivo, JSON.stringify(respaldo, null, 2));
    }
    console.log(`Hechos: ${cambios.length}.`);
}
main().catch((e) => {
    console.error(e);
    process.exit(1);
});
