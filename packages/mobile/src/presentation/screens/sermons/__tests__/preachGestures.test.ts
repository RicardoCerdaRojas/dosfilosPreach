import { describe, expect, it } from '@jest/globals';
import { createGestureGate, edgeTurnsPage, penPressAction, swipeDirection, tapZone, wordTapAction, type TouchPoint } from '../preachGestures';

/** n dedos con ids desde `from`. */
const dedos = (n: number, from = 0): TouchPoint[] => Array.from({ length: n }, (_, i) => ({ identifier: from + i }));

let nextId = 10;
const NEXT = () => (nextId += 10);

describe('toques del atril', () => {
    it('REGRESIÓN: dos toques rápidos de un dedo NO apagan la pantalla; son dos páginas', () => {
        const gate = createGestureGate();
        expect(gate.touchStart(dedos(1), 1000)).toBe(false);
        expect(gate.acceptsTap(1000)).toBe(true);
        expect(gate.touchStart(dedos(1), 1150)).toBe(false);
        expect(gate.acceptsTap(1150)).toBe(true);
    });

    it('dos dedos dos veces seguidas: pantalla negra', () => {
        const gate = createGestureGate();
        expect(gate.touchStart(dedos(2, NEXT()), 1000)).toBe(false);
        expect(gate.touchStart(dedos(2, NEXT()), 1300)).toBe(true);
    });

    it('dos dedos con mucha pausa entre medio: no apaga', () => {
        const gate = createGestureGate();
        gate.touchStart(dedos(2, NEXT()), 1000);
        expect(gate.touchStart(dedos(2, NEXT()), 2000)).toBe(false);
    });

    it('el toque de un dedo durante un gesto de dos dedos no pasa página', () => {
        const gate = createGestureGate();
        gate.touchStart(dedos(2, NEXT()), 1000);
        expect(gate.acceptsTap(1050)).toBe(false);
        expect(gate.acceptsTap(1500)).toBe(true);
    });

    it('tres toques de dos dedos: apaga una vez, no vuelve a apagar con el tercero', () => {
        const gate = createGestureGate();
        gate.touchStart(dedos(2, NEXT()), 1000);
        expect(gate.touchStart(dedos(2, NEXT()), 1200)).toBe(true);
        expect(gate.touchStart(dedos(2, NEXT()), 1400)).toBe(false);
    });

    it('zonas: tercio izquierdo atrás, centro controles, tercio derecho adelante', () => {
        expect(tapZone(100, 900)).toBe('back');
        expect(tapZone(450, 900)).toBe('center');
        expect(tapZone(800, 900)).toBe('forward');
    });
});

describe('revisión adversarial de A3', () => {
    it('un pulgar APOYADO en el borde no convierte cada toque en «dos dedos»', () => {
        const gate = createGestureGate();
        const pulgar = { identifier: 1 };
        gate.touchStart([pulgar], 0);
        // Más tarde, el otro dedo toca dos veces rápido: llega con 2 toques en
        // pantalla cada vez, pero sólo uno es nuevo.
        expect(gate.touchStart([pulgar, { identifier: 2 }], 5000)).toBe(false);
        expect(gate.acceptsTap(5000)).toBe(true);
        expect(gate.touchStart([pulgar, { identifier: 3 }], 5200)).toBe(false);
        expect(gate.acceptsTap(5200)).toBe(true);
    });

    it('deslizar: hacia la izquierda avanza, hacia la derecha retrocede; un toque no desliza', () => {
        expect(swipeDirection(500, 400)).toBe(1);
        expect(swipeDirection(400, 500)).toBe(-1);
        expect(swipeDirection(400, 420)).toBe(0);
        expect(swipeDirection(null, 100)).toBe(0);
    });
});

describe('DOMINGO SEGURO: los costados siempre pasan página', () => {
    const W = 900;
    const cita = { citation: true, reference: false };
    const ref = { citation: false, reference: true };
    const nada = { citation: false, reference: false };

    it('una referencia o una cita en el tercio derecho o izquierdo pasa página, no abre la capa', () => {
        expect(wordTapAction(ref, 850, W, true)).toBe('page');
        expect(wordTapAction(cita, 850, W, true)).toBe('page');
        expect(wordTapAction(ref, 20, W, true)).toBe('page');
        expect(wordTapAction(cita, 20, W, true)).toBe('page');
    });

    it('en el centro se abren: la cita antes que la referencia', () => {
        expect(wordTapAction(ref, 450, W, true)).toBe('reference');
        expect(wordTapAction(cita, 450, W, true)).toBe('citation');
        expect(wordTapAction({ citation: true, reference: true }, 450, W, true)).toBe('citation');
        expect(wordTapAction(nada, 450, W, true)).toBe('page');
    });

    it('el borde exacto del tercio es del centro, como tapZone', () => {
        expect(wordTapAction(ref, 300, W, true)).toBe('reference');
        expect(wordTapAction(ref, 600, W, true)).toBe('reference');
        expect(wordTapAction(ref, 299, W, true)).toBe('page');
        expect(wordTapAction(ref, 601, W, true)).toBe('page');
    });
});

describe('REVISIÓN: sin predicar, las citas del margen se abren', () => {
    it('con el reloj quieto (o VoiceOver), el costado abre la capa', () => {
        expect(wordTapAction({ citation: true, reference: false }, 880, 900, false)).toBe('citation');
        expect(wordTapAction({ citation: false, reference: true }, 10, 900, false)).toBe('reference');
        expect(wordTapAction({ citation: false, reference: false }, 10, 900, false)).toBe('page');
        expect(edgeTurnsPage(10, 900, false)).toBe(false);
        expect(edgeTurnsPage(10, 900, true)).toBe(true);
        expect(edgeTurnsPage(450, 900, true)).toBe(false);
    });
});

describe('DOMINGO SEGURO: el lápiz con candado', () => {
    it('predicando, un toque no lo prende: explica', () => {
        expect(penPressAction(false, true, false)).toBe('hint');
    });
    it('predicando, mantenerlo apretado lo prende', () => {
        expect(penPressAction(false, true, true)).toBe('toggle');
    });
    it('sin reloj, un toque basta; apagarlo, siempre con un toque', () => {
        expect(penPressAction(false, false, false)).toBe('toggle');
        expect(penPressAction(true, true, false)).toBe('toggle');
    });
});

describe('toques sin posición (bosquejo en el iPad, 2026-12-07)', () => {
    it('REGRESIÓN: sin pageX no es un deslizamiento ni un costado: es el centro', () => {
        expect(swipeDirection(500, undefined as unknown as number)).toBe(0);
        expect(swipeDirection(500, Number.NaN)).toBe(0);
        expect(swipeDirection(Number.NaN, 500)).toBe(0);
        expect(tapZone(undefined as unknown as number, 1024)).toBe('center');
        expect(tapZone(Number.NaN, 1024)).toBe('center');
    });

    it('con posición, todo sigue igual', () => {
        expect(swipeDirection(500, 300)).toBe(1);
        expect(tapZone(10, 1024)).toBe('back');
        expect(tapZone(1000, 1024)).toBe('forward');
    });
});
