import { describe, it, expect } from 'vitest';
import { planDeReanudacion, leerRango, pausaDeLaCadena, inicioSinLaPausa, type RecursoParaReanudar } from '../planDeReanudacion';
import { procesarRango, type CargaDeRango, type PuertasDeRango } from '../procesarRango';
import { primerRango } from '../planDeRangos';
import { TANDA_INICIAL } from '../calibrarTanda';

const cortada = (extra: Partial<RecursoParaReanudar> = {}): RecursoParaReanudar => ({
    textExtractionStatus: 'failed',
    extractionFailureReason: 'sin-saldo',
    extractionRunId: 'corrida-1',
    paginasPorTanda: 12,
    extractionProgress: { totalPaginas: 792, ultimoRango: '735-746' },
    ...extra,
});

describe('leerRango', () => {
    it('lee el formato que guarda la cadena', () => {
        expect(leerRango('735-746')).toEqual({ desde: 735, hasta: 746 });
    });
    it('rechaza lo que no es un rango', () => {
        expect(leerRango(null)).toBeNull();
        expect(leerRango('')).toBeNull();
        expect(leerRango('746-735')).toBeNull();
        expect(leerRango('0-12')).toBeNull();
        expect(leerRango('abc')).toBeNull();
    });
});

describe('planDeReanudacion', () => {
    it('Waltke del incidente: retoma desde el último rango hecho, con la misma corrida', () => {
        const plan = planDeReanudacion('res-1', cortada());
        expect(plan).toEqual({
            ok: true,
            carga: {
                resourceId: 'res-1', runId: 'corrida-1', totalPaginas: 792,
                desde: 735, hasta: 746, tamano: 12, densidadMaxima: null,
            },
            rangoQueDebeExistir: { desde: 735, hasta: 746 },
        });
    });

    it('retoma también una cadena que agotó sus intentos o que el barrido dio por caída', () => {
        expect(planDeReanudacion('r', cortada({ extractionFailureReason: 'error' })).ok).toBe(true);
        expect(planDeReanudacion('r', cortada({ extractionFailureReason: 'stalled' })).ok).toBe(true);
    });

    it('si murió antes del primer rango, arranca por el primero y no exige nada en Storage', () => {
        const plan = planDeReanudacion('r', cortada({ extractionProgress: { totalPaginas: 792, ultimoRango: null } }));
        expect(plan.ok && plan.carga.desde).toBe(1);
        expect(plan.ok && plan.carga.hasta).toBe(12);
        expect(plan.ok && plan.rangoQueDebeExistir).toBeNull();
    });

    it('retoma con la densidad más alta medida, para no agrandar la tanda a ciegas', () => {
        const plan = planDeReanudacion('r', cortada({ densidadMaximaDeCorrida: 1555 }));
        expect(plan.ok && plan.carga.densidadMaxima).toBe(1555);
    });

    it('sin tamaño medido usa la tanda inicial', () => {
        const plan = planDeReanudacion('r', cortada({ paginasPorTanda: undefined, extractionProgress: { totalPaginas: 792, ultimoRango: null } }));
        expect(plan.ok && plan.carga.tamano).toBe(TANDA_INICIAL);
    });

    it('no toca una extracción en curso ni una terminada', () => {
        expect(planDeReanudacion('r', cortada({ textExtractionStatus: 'processing' })).ok).toBe(false);
        expect(planDeReanudacion('r', cortada({ textExtractionStatus: 'ready' })).ok).toBe(false);
    });

    it('no retoma fallos que no dejan rangos: pasada única por tiempo, libro vacío, plan pausado', () => {
        expect(planDeReanudacion('r', cortada({ extractionFailureReason: 'timeout' })).ok).toBe(false);
        expect(planDeReanudacion('r', cortada({ extractionFailureReason: 'funcion-pausada' })).ok).toBe(false);
        expect(planDeReanudacion('r', cortada({ extractionFailureReason: null })).ok).toBe(false);
    });

    it('sin corrida o sin avance no hubo cadena: no hay qué continuar', () => {
        expect(planDeReanudacion('r', cortada({ extractionRunId: undefined })).ok).toBe(false);
        expect(planDeReanudacion('r', cortada({ extractionProgress: null })).ok).toBe(false);
        expect(planDeReanudacion('r', cortada({ extractionProgress: { totalPaginas: 0, ultimoRango: null } })).ok).toBe(false);
    });

    it('un avance ilegible o fuera del libro no se adivina', () => {
        expect(planDeReanudacion('r', cortada({ extractionProgress: { totalPaginas: 792, ultimoRango: 'x' } })).ok).toBe(false);
        expect(planDeReanudacion('r', cortada({ extractionProgress: { totalPaginas: 100, ultimoRango: '735-746' } })).ok).toBe(false);
    });
});

/**
 * El recorrido completo: una cadena se corta a mitad de libro, se retoma con
 * el plan, y termina SIN volver a leer ningún rango que ya estaba hecho.
 * Esa es la promesa de «Reanudar»: no repetir las 1 318 páginas del incidente.
 */
describe('reanudar una cadena cortada', () => {
    it('termina el libro y no paga dos veces ningún rango', async () => {
        const total = 300;
        const escritos = new Set<string>();
        const leidos: string[] = [];
        const encolados: CargaDeRango[] = [];
        let ultimoRango: string | null = null;
        let terminados = 0;
        let fallarDesde: number | null = 100;

        const recurso = { userId: 'u1', extractionRunId: 'corrida-1', textExtractionStatus: 'processing' };
        const puertas: PuertasDeRango = {
            async leerRecurso() { return recurso; },
            async latir() { /* sin efecto en el recorrido */ },
            async rangoYaEscrito(_r, _c, rango) { return escritos.has(`${rango.desde}-${rango.hasta}`); },
            async extraerRango(_r, _c, rango) {
                if (fallarDesde !== null && rango.desde >= fallarDesde) {
                    throw new Error('Your prepayment credits are depleted.');
                }
                leidos.push(`${rango.desde}-${rango.hasta}`);
                const paginas = [];
                for (let p = rango.desde; p <= rango.hasta; p++) paginas.push({ page: p });
                return { paginas, muestra: null };
            },
            async guardarRango(_r, _c, rango) { escritos.add(`${rango.desde}-${rango.hasta}`); },
            async guardarTamano() { /* el tamaño no cambia sin muestra */ },
            async guardarAvance(_id, avance) { ultimoRango = avance.ultimoRango; },
            async encolar(carga) { encolados.push(carga); },
            async terminar() { terminados++; },
        };

        const correr = async (primera: CargaDeRango) => {
            let carga: CargaDeRango | null = primera;
            for (let pasos = 0; carga; pasos++) {
                if (pasos > 100) throw new Error('la cadena no termina');
                const antes = encolados.length;
                await procesarRango(puertas, carga);
                carga = encolados.length > antes ? encolados[encolados.length - 1]! : null;
            }
        };

        // 1. La cadena corre hasta que se acaba el saldo.
        const r = primerRango(TANDA_INICIAL, total)!;
        await expect(correr({
            resourceId: 'res-1', runId: 'corrida-1', totalPaginas: total,
            desde: r.desde, hasta: r.hasta, tamano: TANDA_INICIAL, densidadMaxima: null,
        })).rejects.toThrow(/depleted/);
        expect(terminados).toBe(0);
        const leidosAntes = [...leidos];
        expect(leidosAntes.length).toBeGreaterThan(0);

        // 2. Se recarga el saldo y se reanuda con lo que quedó en el recurso.
        fallarDesde = null;
        recurso.textExtractionStatus = 'processing';
        const plan = planDeReanudacion('res-1', {
            textExtractionStatus: 'failed',
            extractionFailureReason: 'sin-saldo',
            extractionRunId: 'corrida-1',
            paginasPorTanda: TANDA_INICIAL,
            extractionProgress: { totalPaginas: total, ultimoRango },
        });
        expect(plan.ok).toBe(true);
        if (!plan.ok) return;
        expect(escritos.has(`${plan.rangoQueDebeExistir!.desde}-${plan.rangoQueDebeExistir!.hasta}`)).toBe(true);
        await correr(plan.carga);

        // 3. El libro terminó una vez, y nada de lo leído antes se volvió a leer.
        expect(terminados).toBe(1);
        const releidos = leidos.slice(leidosAntes.length).filter((x) => leidosAntes.includes(x));
        expect(releidos).toEqual([]);
        expect(Math.max(...[...escritos].map((x) => Number(x.split('-')[1])))).toBe(total);
    });
});

/**
 * La revisión adversarial lo encontró: «Reanudar» reusa la corrida, así que una
 * tarea de la cadena anterior que seguía ESPERANDO en la cola pasaba el guard
 * de corrida y corría junto a la reanudada, leyendo y cobrando cada tramo dos
 * veces. La generación la retira.
 */
describe('una tarea vieja que espera en la cola no corre junto a la reanudada', () => {
    const base = (recurso: { extractionGeneracion?: number }): PuertasDeRango => ({
        async leerRecurso() { return { userId: 'u1', extractionRunId: 'corrida-1', textExtractionStatus: 'processing', ...recurso }; },
        async latir() { /* nada */ },
        async rangoYaEscrito() { return false; },
        async extraerRango() { throw new Error('no debería leer'); },
        async guardarRango() { /* nada */ },
        async guardarTamano() { /* nada */ },
        async guardarAvance() { /* nada */ },
        async encolar() { /* nada */ },
        async terminar() { /* nada */ },
    });
    const vieja: CargaDeRango = {
        resourceId: 'res-1', runId: 'corrida-1', totalPaginas: 300, desde: 118, hasta: 141, tamano: 24, densidadMaxima: null,
    };

    it('la tarea sin generación se retira cuando el recurso ya fue reanudado', async () => {
        const r = await procesarRango(base({ extractionGeneracion: 1 }), vieja);
        expect(r).toEqual({ estado: 'descartado', motivo: 'la cadena fue reemplazada por una reanudación' });
    });

    it('la tarea de la generación vigente sigue', async () => {
        const puertas = { ...base({ extractionGeneracion: 1 }), async rangoYaEscrito() { return true; } };
        const r = await procesarRango(puertas, { ...vieja, generacion: 1 });
        expect(r.estado).toBe('siguiente');
    });

    it('una cadena de antes de este cambio (sin generación en ningún lado) no se rompe', async () => {
        const puertas = { ...base({}), async rangoYaEscrito() { return true; } };
        expect((await procesarRango(puertas, vieja)).estado).toBe('siguiente');
    });

    it('la generación viaja a la tarea siguiente', async () => {
        const encolados: CargaDeRango[] = [];
        const puertas = { ...base({ extractionGeneracion: 2 }), async rangoYaEscrito() { return true; }, async encolar(c: CargaDeRango) { encolados.push(c); } };
        await procesarRango(puertas, { ...vieja, generacion: 2 });
        expect(encolados[0]?.generacion).toBe(2);
    });
});

describe('la pausa no cuenta como trabajo al reanudar', () => {
    const ahora = new Date('2026-12-15T12:00:00Z');
    it('la pausa va del último latido al clic de «Reanudar»; sin latido, cero', () => {
        expect(pausaDeLaCadena(new Date('2026-12-15T03:00:00Z'), ahora)).toBe(9 * 3600_000);
        expect(pausaDeLaCadena(null, ahora)).toBe(0);
        expect(pausaDeLaCadena(new Date('2026-12-15T13:00:00Z'), ahora)).toBe(0);
    });
    it('el inicio se corre por la pausa: «Procesando hace…» y el ritmo miden sólo el trabajo', () => {
        // Empezó a las 2:00, avanzó hasta las 3:00, esperó el saldo hasta las 12:00.
        const inicio = inicioSinLaPausa(new Date('2026-12-15T02:00:00Z'), 9 * 3600_000, ahora);
        expect(inicio?.toISOString()).toBe('2026-12-15T11:00:00.000Z');
        expect(ahora.getTime() - inicio!.getTime()).toBe(3600_000);
    });
    it('nunca queda en el futuro, y sin inicio no inventa uno', () => {
        expect(inicioSinLaPausa(new Date('2026-12-15T11:59:00Z'), 3600_000, ahora)?.getTime()).toBe(ahora.getTime());
        expect(inicioSinLaPausa(null, 1000, ahora)).toBeNull();
    });
});
