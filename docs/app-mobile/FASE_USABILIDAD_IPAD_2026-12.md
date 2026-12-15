# Usabilidad del iPad — lotes 1 a 6

> **Estado (2026-12-15):** lotes 1–5 mergeados, publicados por OTA y vistos por el fundador
> en el iPad. **Lote 6 retomado el 2026-12-15** a pedido del fundador, con la palma apoyada
> y el doble toque del Apple Pencil: va en la build nativa 1.0.0 (8). Ver «Lote 6 — hecho».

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

## Lote 6 — hecho (2026-12-15)

Decisión del fundador: entran las cinco piezas que pedían build nativa. La palma «por si
acaso»: no la vio fallar, pero el código del atril ya la marcaba como supuesto.

| Pieza | Cómo | Dónde |
|---|---|---|
| Palma apoyada | Parche a RNGH (`patches/react-native-gesture-handler+2.32.0.patch`, `patch-package` en el `postinstall` de mobile): cada toque trae `stylus`. RNGH daba el tipo por evento, sacado de un toque cualquiera (`[[event allTouches] anyObject]`, leído en el código nativo). `stylusTouchAmong` elige el toque del lápiz; sin la marca usa el tipo del evento, como antes. | `inkGeometry.ts`, `InkLayer.tsx` |
| Pedal o teclado | Módulo local `modules/atril-nativo` (Expo Modules API). Una vista invisible toma el foco del teclado y manda el código HID de cada pulsación (sin repetición). → ↓ espacio Av Pág avanzan; ← ↑ Re Pág retroceden; Mayús + flecha salta de movimiento; Mayús + espacio retrocede; con Cmd/Ctrl/Opción no hace nada. Con una capa abierta no escucha; con la pantalla negra, la tecla sólo la retira. | `atrilTeclas.ts`, `PreachModeScreen.tsx` |
| Pantalla fija | iPadOS 26: `prefersInterfaceOrientationLocked`, cambiando la implementación de la clase base por nombre de selector (compila y no hace nada antes de iPadOS 26). Opción «Pantalla fija» en los ajustes del atril, prendida por omisión. Apple no garantiza respetarlo (TN3192); en ventana o pantalla dividida puede girar igual. | módulo nativo, `PreachSettingsSheet.tsx` |
| Doble toque del Pencil | `UIPencilInteraction` en la misma vista. Respeta lo elegido en Ajustes del iPad: «Cambiar a goma» y «Cambiar a la anterior» alternan lápiz y goma; «Ignorar» y la paleta no hacen nada. En el atril y en la Biblia, sólo con el lápiz activo. | `atrilTeclas.ts` |
| Reporte de fallos | Ya estaba: Crashlytics desde #740 (B5). Nada que agregar. | `crashReporting.ts` |

**Revisión adversarial (2026-12-15), corregido:**
- en continuo, Mayús + ← desde el primer movimiento volvía a la Lectura sin desplazar el documento (el reloj le cargaba el tiempo con el texto en otro lado);
- el pedal pasaba la página debajo del menú de marcas y, en lo nativo, debajo de cualquier capa o aviso del sistema (la vista mira si su controlador tiene algo presentado encima);
- «Pantalla fija» se ofrecía en iPads que no pueden pedirla (antes de iPadOS 26): ahora sale de una constante del módulo;
- el foco del teclado se revisa cada segundo mientras el atril escucha, y al volver la ventana: si se perdía, el pedal moría en silencio;
- sólo las 7 teclas de página sin Cmd/Ctrl/Opción son del atril; Tab, Esc y los atajos siguen al sistema;
- doble toque: un solo aviso desde iPadOS 17.5, y sólo con la tinta a la vista;
- una recarga de JS ya no deja la app con la pantalla fija;
- RNGH fijado en `2.32.0` exacto y una prueba que falla si el parche no está puesto.

**Sin cambiar, a propósito:** en continuo, Mayús + ← desde la mitad de un movimiento salta al
comienzo del anterior (no al del actual), igual que el riel de movimientos.

**Desde el merge, el runtime cambia** (fingerprint: parche, módulo nativo): las OTA ya no llegan
a la build 1.0.0 (7). Un arreglo urgente para la 7 sale desde un commit anterior al merge.

**Por verificar en el iPad (no se puede en el simulador):** la palma con el Pencil, el doble
toque y si iPadOS respeta el bloqueo de orientación. El pedal real sigue sin probarse; un
teclado Bluetooth manda las mismas teclas.

## Para más adelante (fuera de los lotes, piden decisión)

- Marcas de la Biblia que pasen entre versiones (migración de datos en producción).
- Una segunda versión de la Biblia en español.
- Listas numeradas y tablas fieles en el púlpito (toca la web y los resaltados compartidos).
- Duración objetivo guardada en la cuenta y no solo en el iPad.
- Vista «Próximos domingos».
- Nombre de la pantalla: «Planes» o «Planificador», como en la web.
