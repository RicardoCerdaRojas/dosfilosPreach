# Relanzamiento: un mes completo para todos, después acceso esencial

> **Estado:** APROBADO por el fundador el 2026-12-01 (D1–D12, ver §10). Fase 0 desplegada (#850). Fase 1 lista en rama `feat/relanzamiento-fase1-prueba`.
> **Rótulos:** **[medido]** = lo leí en producción o lo corrí; **[leído]** = lo leí en el código; **[supuesto]** = estimación mía sin medir.
> **Datos personales:** este documento no nombra a ningún usuario. Los casos concretos van en la conversación, no en el repositorio.

---

## 1. Por qué

El fundador lo planteó así: hay cuentas gratuitas que nunca pasan a pagar. Propuso quitar la cuenta gratuita, dar a todos un mes completo y, al terminar, reducir funciones e invitar a actualizar el plan.

La revisión encontró algo más: **el cobro tiene defectos que regalan el servicio sin querer y que impiden medir la conversión.** Si relanzamos sin corregirlos, la prueba de un mes no se terminaría nunca para nadie (ver §3). Por eso el relanzamiento empieza por los cimientos.

## 2. Dónde estamos (producción, 2026-12-01)

| Dato | Valor | |
|---|---|---|
| Usuarios | 14 | [medido] |
| Sin `subscription` (ni plan ni estado) | 7 | [medido] |
| Plan `free` | 1 | [medido] |
| Pro o Personal activos **sin Stripe** (cortesías) | 4, de las cuales 2 parecen cuentas de prueba del fundador | [medido] |
| Pro `past_due` con la suscripción de Stripe **cancelada** desde abril | 1 | [medido] |
| Super admin | 1 | [medido] |
| Pagos reales vigentes en Stripe | **0** | [medido] |
| Activos en los últimos 30 días | 3 (11 llevan más de 90 días sin actividad registrada) | [medido, con `updatedAt` como aproximación] |
| Con sermones / con trabajos exegéticos / con libros subidos | 9 / 4 / 4 | [medido] |
| Contactos fuera de la app (manual para predicadores, formulario de contacto) | 4, de los cuales 2 ya son usuarios | [medido] |

**Precios en producción** (`plans/`) [medido]: Personal US$9, Pro US$14,99, Equipo US$44,99. El landing y `docs/PLANES_MEMBRESIA.md` dicen US$9,99 / 14,99 / 24,99. Hay que fijar cuál vale (D9).

**Lectura de estos números.** Con 14 usuarios y 2 contactos externos, un correo masivo llega a muy poca gente. **El impacto del relanzamiento no sale de la lista actual, sale de traer pastores nuevos** con un landing al día, una medición que funcione y una red de contactos (§8). La lista actual sirve para reactivar y para aprender.

## 3. Defectos que hay que corregir antes (todos confirmados en el código)

1. **El acceso no mira el estado de la suscripción.** [leído, `UsageLimitsService.ts:30…283`] Cada límite lee `subscription.planId`. Si no hay plan, cae en `'basic'` (Personal). Consecuencias:
   - Los **7 usuarios sin suscripción tienen hoy límites de Personal**, no de Free.
   - Un cancelado o moroso conserva su plan pagado para siempre. Es el caso de la cuenta Pro de abril.
   - `AuthorizationService.isPlanActive`, que sí mira el estado, no lo llama nadie.
2. **Los estados de Stripe entran sin traducir.** [leído, `webhook.ts:368-399`]
   - El webhook escribe tal cual `canceled`, `unpaid`, `incomplete_expired` y `paused`.
   - En otras partes se escribe `cancelled`, con doble ele.
   - `subscription.updated` no actualiza `planId` ni el precio.
3. **Cancelar hace oscilar el estado.** [leído, `cancelSubscription.ts:37`] Se escribe `cancelled`, y el próximo evento de Stripe vuelve a escribir `active`. Además, quien elige plan en ese estado abre una **segunda** suscripción.
4. **`invoice.payment_succeeded` fuerza `active`** [leído, `webhook.ts:469`], aunque Stripe diga `trialing`.
5. **Cada actualización dentro de la app regala otros 30 días de prueba con tarjeta** [leído, `createCheckoutSession.ts:225`]. Solo la cortesía se salta la prueba.
6. **Registro con pago primero, roto** [leído y medido]:
   - no lleva `firebaseUID` a Stripe, así que el webhook lo ignora;
   - guarda los ids donde nadie los busca, así que cancelar, cambiar de plan, ver facturas o cambiar tarjeta fallan para ese usuario;
   - el bono inicial queda como saldo de paquete permanente.

   Hoy no afecta a nadie [medido].
7. **No se mide la conversión.** [leído]
   - `register_started`, `register_completed`, `checkout_started`, `checkout_completed` y `login_completed` están declarados y **nunca se disparan**.
   - El píxel de Meta y la API de conversiones no comparten `eventID`, así que Meta contaría doble.
8. **Ningún correo tiene baja real.** [leído]
   - Los enlaces «Darse de baja» llevan a Ajustes.
   - No hay ruta `/unsubscribe` ni cabecera `List-Unsubscribe`.
   - Nadie lee `settings.notifications`.
   - Una campaña así incumple CAN-SPAM, y en la práctica los correos terminan en spam.
9. **Muchos topes viven solo en el navegador** [leído]: chat de Tutores, subidas, proyectos, series y griego. Además, el cobro de exégesis en el servidor sigue en **sombra** (`config/llmBudget.cobroExegesis`). Con prueba completa para todos, **el costo de la prueba no tiene techo real** hasta que eso pase a obligatorio.
10. **Menores:**
    - `FreeStarterCard` lee el plan del usuario de Auth, que no lo tiene, así que se muestra a todos.
    - `FirebasePlanRepository` descarta `exegesisUsdPerMonth` y `bonusInitial`.
    - Una entrada con Google sin cuenta crea un usuario y manda un correo de bienvenida antes de borrarlo.
    - El día 7 del correo del manual lleva a `/register` sin plan, que rebota con un error.
    - El cron de correos no tiene zona horaria.

## 4. El modelo nuevo

### 4.1 Cuatro situaciones de cuenta

| Situación | Quién | Qué tiene |
|---|---|---|
| **Prueba** | toda cuenta nueva, 30 días desde que verifica el correo | Pro completo, **con topes de prueba** (§4.3) |
| **Pago** | suscripción de Stripe vigente | su plan (Personal, Pro o Equipo), como hoy |
| **Cortesía** | plan asignado desde el panel | su plan; la cuota se renueva el día 1 (ya existe, #838) |
| **Acceso esencial** | prueba vencida, suscripción cancelada o impaga, ex gratuitos | todo lo suyo sigue a mano; no se genera trabajo nuevo con el asistente (§4.2); invitación visible a elegir plan |

**Una sola regla en el dominio** decide la situación: `derechoEfectivo(usuario, ahora)`. Devuelve la situación, el plan cuyos límites rigen, el motivo y los días que quedan. La usan la web y las funciones; ningún límite vuelve a leer `planId` suelto.

- Los estados de Stripe se traducen una vez, en el webhook:
  - `trialing` y `active` → pago;
  - `past_due` → pago durante **7 días de gracia** desde el primer fallo, después acceso esencial;
  - `canceled`, `unpaid`, `incomplete_expired` y `paused` → acceso esencial;
  - `cancelAtPeriodEnd` → pago hasta el fin del período.
- **La prueba vence por fecha, no por un cron.** Si el cron se cae, nadie queda con la prueba para siempre.

### 4.2 Qué queda en el acceso esencial (propuesta)

**Principio:** nunca se retiene el trabajo del pastor. Se corta lo que genera trabajo nuevo con el asistente o con costo, no lo que ya hizo.

| Sigue | Se pausa (con invitación a elegir plan) |
|---|---|
| Leer, editar a mano, imprimir, exportar a Word y PDF, compartir y **predicar** sus sermones y trabajos | Estudio guiado nuevo con el asistente, estudios y trabajos exegéticos nuevos |
| Registrar predicaciones, filtros, archivo por años | Subir libros nuevos y extraer páginas |
| La Biblia; el Analizador con sus **datos** (morfología, sintaxis, estructura) | Proyectos nuevos y series nuevas con estudio |
| Sus libros ya subidos: visor, búsqueda y «Citar» | La lectura del asistente en el Analizador, en Tutores y en «Consultar», más allá de **20 consultas al mes** |

Esto respeta la decisión del 2026-06-17: el gratuito muestra el método y no entrega un artefacto terminado sin fricción. Los 20 al mes dejan ver que el asistente sigue ahí.

### 4.3 Topes de la prueba (propuesta)

Pro completo, con un tope mayor que Personal y menor que un mes de Pro:

| Recurso | Prueba | Pro al mes |
|---|---:|---:|
| Estudios exegéticos (US$) | 6 (≈ 3 estudios) | 10 |
| Páginas estándar | 1.000 | 2.500 |
| Páginas premium | 100 | 150 |
| Consultas | 300 | 2.000 |
| Libros en la biblioteca | 15 | 50 |

**Costo máximo de una prueba** que agote todo: del orden de US$8–10 [supuesto: exégesis US$6 más páginas y consultas; falta medir el costo real por página y por consulta]. Una prueba típica cuesta mucho menos.

**Condición:** el cobro de exégesis tiene que pasar de sombra a obligatorio **antes** de abrir las pruebas (defecto 9).

### 4.4 Pagar

- **Sin tarjeta para empezar.** La tarjeta se pide solo al elegir plan.
- **Quien paga durante la prueba no pierde los días que le quedan.** El checkout le pone a Stripe `trial_end` igual al fin de su prueba: elige hoy y el primer cobro llega el día que vence. Nadie recibe 60 días ni pierde 10.
- **Quien paga después de la prueba paga desde ese día**, sin otra prueba. Se cierra el defecto 5.
- **Se retira el registro con pago primero.** `/register?plan=pro` crea una cuenta en prueba y recuerda que eligió Pro, para sugerirlo al final. Se borra el camino `isNewRegistration` y con él el defecto 6.
- **Una prueba por correo.** Se guarda el hash del correo en `pruebas_usadas/`. Una cuenta borrada y vuelta a crear no recibe un segundo mes.

### 4.5 El alta pasa al servidor

Hoy la web escribe el perfil y una regla (`altaFreeValida`) fija su forma exacta [leído, `firestore.rules:270`]. La prueba necesita fechas que el cliente no debe poder escribir. Por eso el alta pasa a una función, `crearCuentaEnPrueba`, que se dispara al crear el usuario de Auth o se llama tras el registro. Esa función:
- escribe el perfil con `trial: {inicio, fin, nivel: 'pro'}`;
- deja las cuotas de prueba en los buckets del plan;
- registra el hash del correo;
- dispara `register_completed`.

La regla vieja se borra. Se aprovecha para **habilitar el alta con Google**, que hoy está bloqueada y crea un usuario de más [leído]. Es menos fricción para un pastor.

## 5. Lo que ve el pastor

- **Durante la prueba:** un indicador discreto en la barra, «Prueba completa · quedan 12 días», que al tocarlo abre Suscripción. En los últimos 7 días pasa a tono de aviso. No hay ventanas emergentes.
- **El día que vence:** una sola pantalla de bienvenida al acceso esencial. Dice qué sigue intacto (todo lo suyo), qué se pausa y cuánto cuesta cada plan, con «Elegir plan» y «Seguir con acceso esencial». Se muestra una vez.
- **En el acceso esencial:**
  - una franja fija y sobria arriba: «Acceso esencial · Tus sermones siguen aquí. Elige un plan para volver a estudiar con el asistente.»;
  - cada función pausada muestra **qué haría** y el botón para elegir plan, no un error;
  - cumple AA, se puede cerrar por sesión y no se puede cerrar para siempre.
- **Suscripción:**
  - el plan sugerido, el que eligió al registrarse o Pro por defecto, aparece primero;
  - durante la prueba dice «el primer cobro será el día X»;
  - los precios salen de `plans/` en producción, la única fuente.
- **Copia:** desaparece «Free» y «sin tarjeta · gratis para siempre». Queda «Prueba completa de 30 días, sin tarjeta» y después «Acceso esencial». Nunca se nombra «IA» (D8).

## 6. Correos del ciclo de vida

**Requisitos previos (defecto 8):**
- página `/preferencias-de-correo` con enlace firmado, sin sesión;
- cabecera `List-Unsubscribe` en todos;
- separar «avisos de cuenta» (siempre se envían) de «novedades y consejos» (se pueden desactivar);
- zona horaria del usuario;
- marcadores idempotentes.

| Día | Correo | Propósito |
|---|---|---|
| 0 | Bienvenida: «Tu primer estudio en 20 minutos» | llevarlo al estudio guiado con un pasaje |
| 2 | «La cita que se comprueba con un clic» | mostrar la página impresa y el visor |
| 5 | «Tu biblioteca responde» | subir un libro y preguntarle |
| 10 | Si no hizo un estudio: «Te ayudo a empezar» (firma el fundador) | reactivar |
| 23 | «Te quedan 7 días» | qué pasa al vencer; nada se pierde |
| 29 | «Mañana termina tu prueba» | elegir plan |
| 30 | «Tu acceso esencial» | qué sigue, qué se pausa, cómo volver |
| +14 / +45 | Novedades reales del mes | volver con algo nuevo, nunca solo «paga» |

Los correos que hoy prometen un cobro automático (`trialEnding5d`, `trialEnding1d`) y el del día 14 dirigido a `free` se reemplazan.

## 7. Medición (sin esto no sabremos si funcionó)

- Disparar los eventos de conversión:
  - `register_started`, `register_completed`, `trial_started`;
  - `activation`: primer estudio guiado terminado, primer libro consultado, primer sermón publicado;
  - `checkout_started`, `checkout_completed`, `trial_expired`.
- Mandar `eventID` al píxel y a la API de conversiones para que Meta no cuente doble.
- Un tablero en `/admin/analytics` con el embudo **visita → alta → activación → pago**, por cohorte semanal.
- **Meta de la primera cohorte (60 días):**
  - 40 % activa en la primera semana;
  - 10 % pasa de prueba a pago [supuesto, referencia común para pruebas sin tarjeta: 5–15 %].

## 8. El relanzamiento

**Mensaje.** Preach no escribe por ti; te ayuda a ser fiel al texto. Orden, estructura, precisión y fidelidad.

**Pruebas que sí podemos afirmar**: todas están desplegadas para todos, o para Pro y por lo tanto dentro de la prueba. El inventario completo está en la conversación del 2026-12-01.
1. La cita dice la **página impresa** del libro, no la hoja del PDF. Cuando no se puede medir, lo dice.
2. **Cada cita se comprueba con un clic:** el libro se abre en esa página, con la frase señalada.
3. **Verificar citas:** página citada contra página hallada. Una cita no encontrada no pasa sin la revisión del autor.
4. El sermón cita lo que **tus libros dicen literalmente**.
5. La bibliografía se lee del propio ejemplar y no se inventa.
6. Se distingue el **dato del texto** (morfología, sintaxis) de la **lectura del asistente**, y en el quiasmo dice «júzgalo tú».
7. Antes de publicar, **escucha el consejo completo**: posturas contrarias tomadas de tu biblioteca, nunca inventadas.
8. **El módulo de sermones:** archivo por años, registro de cada predicación, modo predicación, impreso con diseño de libro y enlace para compartir.

**No prometer** (apagado o solo admin): el Taller de redacción, la voz del predicador, la app Púlpito (beta), la Suite de Enseñanza, la consejería, ni «Aplicaciones conectadas», cuyo texto nombra a «Claude».

**Canales, por impacto esperado:**
1. **Red del fundador:** compañeros y profesores del seminario, pastores conocidos, la iglesia. Un mensaje personal con enlace a la prueba. A esta escala es lo que más convierte.
2. **Landing al día.** Hoy dice BHS y NA28 (la app usa WLC/OSHB y SBLGNT), exporta «Markdown», nombra la «IA» y promete la Suite y la consejería. No muestra nada de junio a diciembre.
3. **Usuarios actuales** (14): correo «Preach se renovó: un mes completo para ti» con la prueba de regalo (D5), y dos seguimientos del ciclo (§6).
4. **Meta**, **solo después de que la medición funcione**. Sin eventos de conversión, gastar en anuncios es a ciegas.
5. Más adelante: invitar a un colega para que ambos sumen 15 días.

**Borrador del correo a usuarios actuales** (asunto: «Preach cambió mucho. Te regalo un mes para verlo»):

> Hola, {nombre}:
>
> Desde que abriste tu cuenta, Preach cambió casi por completo. No para escribir más rápido, sino para ayudarte a ser más fiel al texto.
>
> Tres cosas que puedes probar hoy:
> - Cada cita dice la página del libro impreso, y con un clic se abre ahí.
> - Tu biblioteca responde: le preguntas a tus libros y te contestan con la página.
> - Tus sermones quedan ordenados por año, con cada vez que los predicaste.
>
> Te activé un mes completo, sin tarjeta, para que lo pruebes con el pasaje que vas a predicar este domingo.
>
> [Abrir Preach]
>
> Ricardo

## 9. Fases (un PR por fase, un commit por unidad)

| Fase | Qué entra | Visible al usuario |
|---|---|---|
| **0. Cimientos del cobro** | `derechoEfectivo` en el dominio (copia en functions con prueba de paridad); límites del navegador y cuota de consultas del servidor según el derecho; webhook con estados traducidos, gracia desde el primer fallo, el pago no pisa `trialing`, el plan se sincroniza con el precio; cancelar y reactivar sin oscilar; `changePlanForUser` ve pruebas y morosos; repositorio de planes con exégesis y bono; cortesía con los dos ids. **Los topes de Tutores en el servidor pasan a la fase 1** (hoy el chat se revisa en el navegador; con la prueba abierta a todos debe revisarse en el servidor) | Solo corrige casos rotos. Medido: 8 cuentas pasan al esencial (7 sin suscripción, que tenían Personal por error, y la Pro morosa de abril) |
| **0.b Datos** (desde el panel, sin script) | anular la cortesía de Jonathan (cambiar plan a free) y borrar las 2 cuentas de prueba del fundador (D6). La Pro morosa no necesita script: la regla ya la lleva al esencial | — |
| **1. Prueba inversa** | `crearCuentaEnPrueba` y la regla nueva; topes de prueba; una prueba por correo; alta con Google; checkout con `trial_end` y sin prueba repetida; retiro del registro con pago primero; cobro de exégesis obligatorio (con OK) | Alta nueva |
| **2. Experiencia** | indicador de días; pantalla del día 30; franja y funciones pausadas; Suscripción con plan sugerido; copia sin «Free»; i18n | Sí |
| **3. Correos** | preferencias y baja; `List-Unsubscribe`; ciclo del §6; zona horaria | Sí |
| **4. Medición** | eventos, `eventID`, tablero del embudo por cohorte | Admin |
| **5. Relanzamiento** | landing al día; precios únicos; regalo de prueba a los actuales (D5, con OK); correo de anuncio; mensajes personales; Meta después | Sí |

Orden recomendado: 0 → 1 → 4 → 2 → 3 → 5.

**Fase 1, cómo quedó (2026-12-01):**
- La prueba empieza cuando el correo está VERIFICADO; antes, el perfil nace con `pruebaPendiente`.
- Una prueba por correo NORMALIZADO: sin `+etiqueta`, y en Gmail sin puntos.
- Antes de desplegar hay que sembrar `plans/prueba` y `plans/esencial` con `scripts/billing/sembrar-planes-relanzamiento.ts --apply`. Si faltaran, rigen `free` y `pro`.
- Pasar `config/llmBudget.cobroExegesis` a `obligatorio`: seis semanas de métricas sin una llamada sin reserva.
- Pagar durante la prueba conserva los días (`trial_end`). La cuota de Pro llega con el primer cobro real.
- Límites conocidos:
  - el CONTEO de consultas sigue en el navegador; el tope se revisa en el servidor, con un máximo de 120 llamadas por hora;
  - la app móvil no crea el perfil (ya pasaba antes);
  - las páginas de acceso usan colores literales (heredado; AuthLayout siempre claro).

**Pendientes que la revisión adversarial de la fase 0 dejó para después:**
- **Fase 1:**
  - Los baldes de `processingBalance` (páginas y exégesis en US$) no miran el estado: un cancelado o moroso gasta lo que le quedó del mes. `resetUserPlanQuota`, `backfillPlanQuotas` y `backfillExegesisQuotas` siembran según el `planId` suelto.
  - El registro con pago primero sigue sin `firebaseUID`, así que el webhook no le aplica eventos. Se retira en esta fase (D7). Hoy no hay cuentas así.
  - Los topes de Tutores tienen que revisarse en el servidor.
- **Fase 2:** la barra lateral, el encabezado de Suscripción, `ProcessingQuotaUsageCard`, Tutores y el panel muestran el `planId` suelto. Para la Pro de abril dicen «Pro» mientras los límites ya son los del esencial. Hay que mostrar la situación de `derechoEfectivo`. La medición va antes que la experiencia para que la primera cohorte ya se mida.

## 10. Decisiones del fundador

| # | Decisión | Recomendación | Decidido 2026-12-01 |
|---|---|---|---|
| D1 | Nivel de la prueba | Pro con topes (§4.3) | sí |
| D2 | Topes de la prueba | los del §4.3 | sí |
| D3 | Qué queda en el acceso esencial | el §4.2, con 20 consultas al mes | sí |
| D4 | Tarjeta | no para empezar; quien paga en la prueba conserva sus días | sí |
| D5 | Regalo a los actuales que no pagan (9 cuentas) | sí: un mes completo el día del relanzamiento | sí |
| D6 | Las 4 cortesías | mantener las 2 reales; las 2 de prueba, a acceso esencial o borrarlas (nombres en la conversación) | mantener solo la de Jorge; anular la de Jonathan; borrar las 2 cuentas de prueba del fundador (usa su cuenta super admin) |
| D7 | Registro con pago primero | retirarlo | sí |
| D8 | Nombrar «IA» en la copia | no; «el asistente» y «Preach» | no nombrar «IA»; en la interfaz «el asistente» o «Preach»; «Algoritmo Preach» como nombre de marca si hace falta; «LLM» solo donde se necesite el término técnico (p. ej., textos legales) |
| D9 | Precios | confirmar Personal 9 / Pro 14,99 / Equipo 44,99 (producción) o los del landing; ¿plan anual? | confirmados: Personal 9 / Pro 14,99 / Equipo 44,99 |
| D10 | Gracia por pago fallido | 7 días | sí |
| D11 | Alta con Google | habilitarla en la fase 1 | sí |
| D12 | Nombre del estado reducido | «Acceso esencial» | sí |

## 11. Fase 5, plan detallado (2026-12-03)

**Decidido por el fundador (2026-12-03):** la copia del landing en la app se redirige y se borra; el landing muestra capturas reales; el regalo D5 se da con un botón del panel que primero muestra la lista; lectura de `plans/` autorizada.

**Leído en producción (2026-12-03, solo lectura):**
- `plans/`: Personal 9 / Pro 14,99 / Equipo 44,99 al mes; 90 / 150 / 450 al año. Están bien.
- `plans/free` sigue activo y público. La app lo filtra por precio 0, pero el aviso «¿Solo quieres probar?» lo ofrece igual.
- `plan_translations` (pro, team): dice «Asistente de sermones con IA» / «AI-powered sermon assistant», y en pro, «Tutores Greek/Hebrew incluidos».

**Inventario del landing (código):**
- Hay dos copias. La de Astro (`packages/landing`) sale en preach.dosfilos.com. La de React (`packages/web/src/pages/Landing.tsx`) sigue viva en app.preach.dosfilos.com/. Las dos leen `i18n/locales/*/landing.json`.
- Precios fijos en el código: `packages/landing/src/config/plans.ts` y `domain/config/planMetadata.ts`, con 9,99 / 14,99 / 24,99.
- Ofrece un plan «Free» y una prueba con tarjeta que se cobra sola (pricing, FAQ y JSON-LD), cuando el registro ya ofrece 30 días sin tarjeta.
- Lo que dice y ya no corresponde:
  - BHS y NA28, cuando la app usa WLC/OSHB y SBLGNT;
  - exportar a «Markdown»;
  - consejería: persona, caso de uso, tutor y «Pastor Noutético»;
  - 7 menciones de «IA»;
  - «5 especialistas».
- `og-preview.png` (diciembre de 2025): dice «4.8/5», «10+ pastores confiando» y «La IA te entrena».
- No hay capturas: solo maquetas en código.

**Unidades (un PR, un commit por unidad):**
1. **Un solo landing.**
   - En app.preach…/, sin sesión, lleva a preach.dosfilos.com/{es|en}/ **con la misma consulta** (utm, fbclid); con sesión, al panel.
   - Se borran `Landing.tsx`, sus secciones y maquetas, y `/landing-v0`.
   - En `web/index.html` salen el FAQ JSON-LD y la oferta «price 0».
2. **Precios y prueba, una sola verdad.**
   - `plans.ts` y `planMetadata` pasan a 9 / 14,99 / 44,99 con los límites de producción, más una prueba de paridad.
   - Desaparece «Free».
   - El llamado pasa a ser «Probar 30 días». Va con esta línea: «Prueba completa de 30 días, sin tarjeta. Al terminar no se cobra nada: sigues en acceso esencial con todo lo tuyo.»
   - El recuadro gratuito pasa a explicar el acceso esencial.
   - Se reescribe la FAQ de la prueba.
   - Se quita `FreeTierBanner`.
   - El enlace `register?plan=free` pasa a ser `register`.
   - Se corrige la página de gracias del manual.
   - Script `corregir-textos-de-planes` (simulación y `--apply`, con OK): limpia `plan_translations` y deja `plans/free` como no público.
   - Se actualiza `docs/PLANES_MEMBRESIA.md`.
3. **Lo que el landing afirma, verdadero** (es y en):
   - **Pilares según las pruebas del §8:**
     - Biblioteca: página impresa, comprobar con un clic, verificar citas, bibliografía leída del ejemplar.
     - Idiomas: WLC/OSHB y SBLGNT; el dato del texto se distingue de la lectura del asistente.
     - Tutores: sin consejería.
     - Sermones: archivo por años, registro de predicaciones, modo predicación, impreso con diseño de libro, enlace para compartir, series.
   - Sale la consejería entera.
   - Las 7 menciones de «IA» se reescriben (D8).
   - La banda de cifras pasa a afirmaciones comprobables.
   - Exportar: PDF impreso y Word, en lugar de Markdown.
4. **Capturas reales.**
   - Reuso las 3 de los correos y saco el archivo de sermones, el impreso y la verificación de citas, con una sesión de Chrome aparte en la que entra el fundador. Sin llamadas pagas.
   - Nueva `og-preview.png` de 1200×630 generada desde HTML con la marca, sin prueba social inventada.
   - Las maquetas sin uso se borran.
5. **Regalo del relanzamiento + anuncio.**
   - Callable `regaloDelRelanzamiento`, solo para el super admin:
     - sin confirmar, devuelve la lista: cuentas en acceso esencial, sin admin, cortesía ni pago, que no recibieron el regalo;
     - con `confirmar` y los uids, abre 30 días con `trial.origen='regalo'` (lógica compartida con `extendUserTrialAdmin`), recarga los baldes y manda el correo «Preach cambió mucho. Te regalo un mes para verlo» (§8), de tipo aviso, firmado por el fundador y con respuesta a su correo, con las capturas.
     - Reclamo con `create()`: una vez por cuenta. Queda en la auditoría.
   - En el panel, el botón con la lista y casillas, y el anuncio en `/admin/email-previews`.
   - El ciclo ya manda los avisos del fin (faltan 7, mañana, día 30) a cualquier origen.
   - Embudo: una fila «Regalo del relanzamiento» con recibieron / volvieron / activaron / pagaron.
6. **Fuera del código:** el texto de los mensajes personales para la red del fundador. Meta, después.

**Orden del día del relanzamiento:** desplegar → el fundador revisa el landing → corre el script de textos (con OK) → botón del regalo → mensajes personales.
