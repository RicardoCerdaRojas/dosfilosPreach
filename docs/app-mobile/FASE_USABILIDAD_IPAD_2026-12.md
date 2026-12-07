# Usabilidad del iPad — lotes 1 a 6

> **Estado (2026-12-07):** lotes 1–5 mergeados y publicados por OTA al canal `preview`
> (el iPad del fundador). **Lote 6 DIFERIDO por decisión del fundador.** Falta la prueba
> del fundador en el iPad de cada lote.

## Por qué existe

Una revisión de la app en el iPad mostró fricciones en el momento más delicado (el domingo,
predicando) y en la semana previa (preparar, planes, Biblia). Se propusieron seis lotes, cada
uno un PR completo y probable en el dispositivo. Los cinco primeros caben en una
actualización OTA. El sexto necesita una build nativa nueva.

## Lotes entregados

| # | Lote | PR | OTA `preview` | Qué cambió |
|---|---|---|---|---|
| 1 | Domingo seguro | #876 | `66dad881…` | Bordes pasan página solo predicando; lápiz con candado (mantener apretado); avisos de tiempo **visibles** (borde + rótulo, el iPad no vibra); al rotar o cambiar la letra se conserva el párrafo; botones de 44 pt. |
| 3 | Planes que avanzan | #877 | `e0789ee0…` | «Ya la prediqué» y «Predicar este domingo» por semana; Inicio pregunta «¿La predicaste?»; plan como pantalla propia en vertical. |
| 2 | Preparar sin olvidos | #878 | `9ad385c2…` | Botón «Ensayar» (el tiempo del ensayo queda solo en el iPad, nunca en `preachingHistory`); «Para el domingo» en el detalle; apertura en 3 s desde la copia; guardado automático sin conexión de lo que viene. |
| 4 | Biblia rápida | #879 | `6d11a96e…` | Escribir un pasaje salta a él; abrir pasaje desde Inicio, marcas y sermón; selector libro → capítulo → versículo; capítulo anterior/siguiente; «atrás». |
| 5 | Legible y accesible | #880 | `808381be…` | Contraste AA en todos los temas y modos del atril (prueba `contrast.test.ts`); `IconButton` de 44 pt; borde de selección en tinta electrónica. |

Todas las OTA salieron con el fingerprint `2de2752637aa783c8fadbfd51099ab72edf00ffc` sin cambios.

### Decisiones tomadas

1. Orden 1 → 3 → 2 → 4 → 5: el atril del domingo primero, porque ahí no se puede corregir nada.
2. El tiempo de ensayo se guarda solo en el iPad: es práctica, no historial.
3. «Ya la prediqué» escribe en `preachingHistory` por el mismo camino que la salida del púlpito.
4. Lote 6 diferido (abajo).

## Lote 6 — Build nueva (DIFERIDO)

**Alcance propuesto:**

- **Pedal Bluetooth o teclado** para pasar página y saltar de movimiento dentro del púlpito.
  Los pedales de músicos (AirTurn, PageFlip y similares) y los pasadores de diapositivas se
  presentan como teclado HID: mandan flechas, Re Pág/Av Pág o espacio.
- **Orientación fija dentro del púlpito:** al empezar a predicar, la pantalla queda en la
  orientación elegida y no gira si se mueve el iPad. Al salir del púlpito, vuelve a girar libre.

Es el mismo ítem que **L-4** de [FASE_ATRIL_TINTA_Y_LECTURA_2026-10.md](./FASE_ATRIL_TINTA_Y_LECTURA_2026-10.md)
y el «pasadores BT/pedal» de la fase F3 de [pulpito-plan.md](./pulpito-plan.md).

**Por qué se difirió:**

1. Ambas piezas piden código nativo: React Native no entrega a JS las teclas de un teclado
   físico en iOS, y `expo-screen-orientation` no está instalado. Cambia el fingerprint, así que
   no viaja por OTA: hay que compilar e instalar una build nueva en el iPad.
2. El fundador no tiene pedal confirmado. Sin un pedal real no se puede verificar el supuesto
   principal (qué teclas manda cada modelo).

**Condición para retomarlo:** el fundador lo pide y tiene un pedal o pasador en la mano.
Conviene juntarlo con la próxima build que se suba a TestFlight, para instalar una sola vez.

### Notas de diseño para cuando se retome

- **Teclas.** Módulo propio con Expo Modules API que escuche `pressesBegan` / `UIKeyCommand`
  en iOS y emita un evento a JS. Mapa inicial: → ↓ Av Pág espacio = página siguiente;
  ← ↑ Re Pág = página anterior; Mayús + flecha (o pulsación larga, según el pedal) = movimiento
  siguiente/anterior. Escuchar solo con el púlpito abierto; fuera de él, nada cambia.
- **Verificar con el pedal real** qué modo de fábrica trae (muchos AirTurn tienen varios modos
  de teclas) y documentar el modelo probado.
- **Orientación.** `expo-screen-orientation`: bloquear al entrar a predicar, liberar al salir
  y también al cerrar por error o por fondo. Riesgo a verificar: en iPad, el bloqueo exige que
  la app no participe en multitarea (`ios.requireFullScreen`); en iPadOS reciente Apple cambió
  ese modelo. Probar en el iPad antes de prometerlo, y si no se puede bloquear, ofrecer al menos
  que el atril recuerde la orientación con que se empezó.
- **Despliegue.** La build nueva cambia el runtime: las OTA posteriores llegan solo a quien la
  instale. Pasos: subir `CFBundleVersion`, build EAS `preview` para el iPad del fundador
  (instalación por cable con `xcrun devicectl device install app`) y build `production` para
  TestFlight, ambas desde el mismo commit.
- **Pruebas.** Unidad: mapa de teclas → acción del atril (incluye teclas ignoradas fuera del
  púlpito). Dispositivo: pedal real, rotación con bloqueo, salir del púlpito libera.

## Para más adelante (fuera de los lotes, piden decisión)

- Marcas de la Biblia que pasen entre versiones (migración de datos en producción).
- Una segunda versión de la Biblia en español.
- Listas numeradas y tablas fieles en el púlpito (toca la web y los resaltados compartidos).
- Duración objetivo guardada en la cuenta y no solo en el iPad.
- Vista «Próximos domingos».
- Nombre de la pantalla: «Planes» o «Planificador», como en la web.
