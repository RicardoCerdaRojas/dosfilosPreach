import { useCallback, useEffect, useRef, useState } from 'react';

/** «12:05»; pasado el tiempo, «+1:23» (cuánto se pasó). */
export function formatPreachTime(seconds: number): string {
    const pasado = seconds < 0;
    const s = Math.abs(seconds);
    const texto = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    return pasado ? `+${texto}` : texto;
}

/**
 * El cronómetro del púlpito con el RELOJ, no contando ticks (fase 5.1). Antes
 * restaba 1 por cada `setInterval` de un segundo: con la pestaña en segundo
 * plano, la pantalla bloqueándose o el navegador ocupado, el intervalo se
 * atrasa y el cronómetro mentía. Ahora guarda cuándo arrancó y lo acumulado;
 * el tick solo redibuja. Al llegar a cero sigue contando el tiempo pasado.
 */
export function usePreachTimer(initialMinutes = 30, now: () => number = Date.now) {
    const [targetMinutes, setTargetMinutesState] = useState(initialMinutes);
    // Cuándo arrancó la corrida actual (null = detenido) y lo acumulado antes.
    const desde = useRef<number | null>(null);
    const acumulado = useRef(0);
    const [running, setRunning] = useState(false);
    const [, redibuja] = useState(0);

    useEffect(() => {
        if (!running) return;
        const id = setInterval(() => redibuja((x) => x + 1), 250);
        return () => clearInterval(id);
    }, [running]);

    const elapsedMs = acumulado.current + (desde.current !== null ? now() - desde.current : 0);
    const elapsedSeconds = Math.floor(elapsedMs / 1000);

    const start = useCallback(() => {
        if (desde.current === null) desde.current = now();
        setRunning(true);
    }, [now]);
    const pause = useCallback(() => {
        if (desde.current !== null) {
            acumulado.current += now() - desde.current;
            desde.current = null;
        }
        setRunning(false);
    }, [now]);
    const reset = useCallback(() => {
        desde.current = null;
        acumulado.current = 0;
        setRunning(false);
        redibuja((x) => x + 1);
    }, []);
    /** Cambia la duración y vuelve a cero (como «Guardar y reiniciar»). */
    const setTargetMinutes = useCallback(
        (m: number) => {
            setTargetMinutesState(Math.max(1, Math.round(m)));
            reset();
        },
        [reset],
    );

    return {
        targetMinutes,
        setTargetMinutes,
        running,
        elapsedSeconds,
        timeLeft: targetMinutes * 60 - elapsedSeconds,
        start,
        pause,
        toggle: () => (desde.current !== null ? pause() : start()),
        reset,
    };
}
