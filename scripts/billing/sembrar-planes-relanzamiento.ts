/**
 * Crea `plans/prueba` y `plans/esencial` (relanzamiento, fase 1). Hay que
 * correrlo ANTES de desplegar la fase 1: desde ahí `derechoEfectivo` manda a
 * esos planes, y sin ellos los límites dirían «Plan no encontrado».
 *
 *   npx tsx scripts/billing/sembrar-planes-relanzamiento.ts            # simula
 *   npx tsx scripts/billing/sembrar-planes-relanzamiento.ts --apply    # escribe
 *
 * No pisa un plan que ya exista salvo con --sobrescribir. Los dos quedan
 * `isActive: false` e `isPublic: false`: no se ofrecen ni se asignan desde el
 * panel; solo los usa la regla.
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { LIMITES_DE_PRUEBA, LIMITES_ESENCIALES } from '../../packages/functions/src/billing/planesDelRelanzamiento';

initializeApp({ credential: applicationDefault(), projectId: 'dosfilosapp' });
const db = getFirestore();
const aplicar = process.argv.includes('--apply');
const sobrescribir = process.argv.includes('--sobrescribir');

async function main() {
    const [pro, free] = await Promise.all([db.doc('plans/pro').get(), db.doc('plans/free').get()]);
    if (!pro.exists || !free.exists) throw new Error('Faltan plans/pro o plans/free para copiar módulos y funciones');
    const planes = {
        prueba: {
            name: 'Prueba completa', description: '30 días con las funciones de Pro, sin tarjeta',
            limits: LIMITES_DE_PRUEBA, modules: pro.get('modules') ?? [], features: pro.get('features') ?? [],
        },
        esencial: {
            name: 'Acceso esencial', description: 'Tu trabajo sigue a mano; elige un plan para volver a estudiar con el asistente',
            limits: LIMITES_ESENCIALES, modules: free.get('modules') ?? [], features: free.get('features') ?? [],
        },
    };
    for (const [id, plan] of Object.entries(planes)) {
        const ref = db.doc(`plans/${id}`);
        const existe = (await ref.get()).exists;
        console.log(`plans/${id}: ${existe ? 'YA EXISTE' : 'nuevo'}`, JSON.stringify(plan.limits));
        if (existe && !sobrescribir) { console.log('  → no se toca (usa --sobrescribir)'); continue; }
        if (!aplicar) { console.log('  → simulación: no se escribe'); continue; }
        await ref.set({
            ...plan,
            pricing: { currency: 'USD', monthly: 0, yearly: 0 },
            bonusInitial: { standardPages: 0, premiumPages: 0, exegesisUsd: 0 },
            stripeProductIds: [],
            isActive: false, isPublic: false, isLegacy: false, sortOrder: 99,
            createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
        });
        const leido = (await ref.get()).data();
        console.log(`  → escrito y leído de vuelta: limits=${JSON.stringify(leido?.limits)}`);
    }
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
