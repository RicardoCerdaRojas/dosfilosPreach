# Módulo de sermones: informe de revisión y plan de mejora

Fecha: 2026-11-30. Estado: **aprobado por el fundador el 2026-11-30** (D1–D5 = sí). Fase 0 en curso.

## 1. Qué se revisó y cómo

Alcance: la lista de sermones (tarjetas y filas), el detalle, la edición, y lo que se alcanza desde ellas (publicar, duplicar, compartir, exportar, registrar predicación, modo predicación en la web).

Se leyó el código de la rama `feat/impresion-sermon-trabajos` (PR #839, el estado más nuevo). Cuatro revisiones independientes, de solo lectura:

| Revisión | Pregunta |
|---|---|
| Arquitectura | ¿Las piezas están bien separadas, sin duplicar, con pruebas? |
| Funcionalidad | ¿Sirve para las tareas de la semana de un predicador? |
| Diseño y accesibilidad | ¿Se lee bien, es consistente con la marca, cumple contraste AA, sirve en tablet? |
| Errores y robustez | ¿Dónde se pierde trabajo, dónde falla, quién puede leer qué? |

**Qué tan firme es cada cosa.** Todo lo de este informe fue **leído en el código**. Nada se probó en el navegador ni en producción. Los seis hallazgos marcados ✔ los volví a comprobar yo en el código después de recibir las revisiones. Los contrastes se calcularon con los colores de `index.css`, no se midieron en pantalla. Los tamaños (S, M, L) son estimaciones.

## 2. Diagnóstico en una página

El módulo funciona para escribir un sermón y publicarlo, pero tiene cuatro problemas de fondo:

1. **Se puede perder trabajo.** El editor no avisa de cambios sin guardar, y si el sermón está abierto en dos pestañas o dispositivos, el último guardado pisa al otro sin aviso (incluso devuelve a «borrador» un sermón ya publicado).
2. **El estado del sermón no es confiable.** «Publicar» hace dos cosas distintas según desde dónde se pulse; el chip de estado tiene tres versiones con colores distintos; y varias acciones dicen «listo» sin hacer nada (desvincular de un proyecto, vaciar la categoría, compartir).
3. **La lista no ayuda a encontrar el sermón del domingo.** No conoce la fecha de predicación, busca solo por título, y no tiene filtros por libro, año ni «ya predicado».
4. **Pantalla e impreso no parecen el mismo producto.** El Word y el PDF nuevos distinguen pasaje, extracto y frase destacada; la pantalla usa una cita gris genérica, un emoji y chips que no cumplen contraste.

Además hay dos huecos de permisos que conviene cerrar antes que todo lo demás (sección 3.1).

## 3. Hallazgos

### 3.1 Seguridad y permisos

| # | Hallazgo | Dónde | Firmeza |
|---|---|---|---|
| S1 | La regla de actualización no exige que el dueño del sermón siga siendo el mismo. Un usuario puede crear un sermón y «regalárselo» a otro cambiando `userId`. | `firestore.rules:98` | ✔ leído |
| S2 | El detalle y el modo predicación dibujan HTML crudo del contenido sin limpiarlo. Sumado a S1, un sermón ajeno con código podría ejecutarse en la sesión de otro pastor. | `SermonPreview.tsx:260`, `preach.tsx:529,604` | ✔ leído; que el código llegue a ejecutarse es **probable, no probado** |
| S3 | Cualquier usuario con sesión puede listar **todos** los sermones compartidos, con el documento entero (estudio, notas del historial). El enlace con clave no protege nada. | `firestore.rules:82,92` | ✔ leído |
| S4 | El enlace público exige tener sesión: a quien no tiene cuenta le sale «Error al cargar el sermón». | `firestore.rules:91-93` | leído |
| S5 | La revisión de posturas contrarias y las reglas de publicación corren solo en el navegador; las reglas del servidor no validan el estado. | `SermonService.ts:75-104` | leído |

### 3.2 Errores que el usuario ve hoy

| # | Hallazgo | Dónde | Firmeza |
|---|---|---|---|
| E1 | **El botón Compartir no hace nada.** No tiene acción; el diálogo es inalcanzable. | `detail.tsx:393` | ✔ leído |
| E2 | **«Desvincular del proyecto» dice éxito y no desvincula.** Igual al vaciar categoría, autor o serie: el valor viejo reaparece. | `Sermon.ts:439-472` | ✔ leído |
| E3 | **Salir del editor pierde lo escrito sin aviso** (flecha Volver, menú, recargar, cerrar). | `edit.tsx:141`, `sermon-form.tsx` | ✔ leído |
| E4 | **Dos pestañas: gana la última**, y puede despublicar en silencio. | `SermonService.ts:94-104` | leído |
| E5 | La fecha de una predicación registrada se corre un día en toda América. | `detail.tsx:97,262` | leído |
| E6 | El borrado masivo incluye sermones seleccionados que ya no se ven tras filtrar. | `sermons.tsx:362` | leído |
| E7 | Elegir «Archivados» y pasar a «Estudios en curso» muestra «no tienes estudios», aunque existan. | `sermons.tsx:81-85` | leído |
| E8 | Tras borrar o archivar desde el detalle, la lista sigue mostrando el sermón hasta 60 s. | `use-sermons.ts:112-212` | leído |
| E9 | Borrar deja huérfanos (anotaciones, historial, versiones, copia publicada) y no avisa. Borrar la raíz de un grupo puede ser borrar el borrador con todo el estudio. | `FirebaseSermonRepository.ts:50-53` | leído |
| E10 | Modo predicación: escribir una «b» en un campo apaga la pantalla; el cronómetro se atrasa en segundo plano; si el sermón no existe queda cargando para siempre. | `preach.tsx:141-178,320` | leído; efecto supuesto |
| E11 | El editor escribe el contenido completo del sermón en la consola del navegador en cada apertura. | `sermon-form.tsx:57-59` | ✔ leído |
| E12 | Textos que rompen la regla del asistente: «expertos AI», «Modelo: …». | `sermons.json:76`, `sermonDetail.json:185,192` | leído |

### 3.3 El estado y «Publicar»

- **Dos modelos de publicación.** El asistente de pasos publica una **copia** y deja el borrador; el detalle y el editor publican **el mismo sermón**. Un borrador del asistente publicado desde el detalle queda sin copia y sin el registro de autoría.
- **En la lista, el par borrador + copia se ve como «Borrador»**; la copia publicada queda escondida en la segunda diapositiva de la tarjeta.
- **Sin reglas de transición.** El selector del editor pasa de publicado a borrador o archivado directo.
- **«Desarchivar» no existe** como acción; solo cambiando el selector del editor.
- La misma acción se llama «Crear nueva versión…», «Duplicar…» y «Nueva versión» según la pantalla.

### 3.4 Tareas del predicador

| Tarea | Hoy | Falta |
|---|---|---|
| Encontrar el sermón del domingo | Lista ordenada por última edición; búsqueda por título | Fecha de predicación visible, orden «próximos», búsqueda por pasaje y sin acentos |
| Saber qué le falta a cada sermón | Chip de estado | Indicador de «sin fecha / sin pasaje / sin predicar» |
| Corregir el manuscrito | Editor con panel del tutor | Guardado visible, aviso al salir, pasaje estructurado (hoy es texto libre) |
| Preparar la versión de púlpito | Tamaño de letra, resaltados, Word y PDF | El tamaño no se recuerda; los resaltados viven en un solo navegador y no pasan a la tablet; duración fija en 30 min |
| Predicar (web) | Modo predicación con cronómetro | Atajos seguros, pantalla siempre encendida, reloj exacto |
| Registrar que se predicó | Escondido en Historial → Agregar | Ofrecerlo al terminar de predicar; ocasión; editar y borrar entradas |
| Archivo de años | Tres pestañas que repiten el mismo sermón | Filtros por libro, año, etiqueta, predicado; paginación; asignar serie desde el sermón |
| Compartir | Botón muerto | Todo |

### 3.5 Diseño y accesibilidad

- **Contraste bajo AA** (mínimo 4,5:1): chip «Borrador» 1,9:1; chips de «Versión» 2,6–2,9:1; «Publicado» 4,1:1; botón rojo de borrar 3,8:1. Los colores correctos **ya existen en la marca** y no se usan.
- **Jerarquía de la tarjeta al revés:** lo primero es la fecha de edición sin rótulo; el pasaje, que es lo que identifica a un sermón, queda último y en gris chico.
- **Tarjetas y filas no ofrecen lo mismo:** vincular a proyecto solo en filas; selección múltiple solo en tarjetas.
- **Sin teclado y sin tablet:** títulos clicables que no reciben foco; la casilla de selección solo aparece al pasar el mouse; botones de 24–32 px (mínimo táctil: 44).
- **Modo oscuro roto** en detalle y editor (fondos blancos fijos).
- **Barra del detalle con nueve controles**, casi todos solo-icono sin nombre accesible; «Publicar» está escondido bajo el rótulo «Compartir».
- **El título fijo del detalle nunca aparece** (escucha el scroll de la ventana y el scroll ocurre en un contenedor interno).
- **Estados:** spinner de página completa en vez de esqueletos; no hay estado de error; «sin resultados» no ofrece limpiar filtros.
- **Barra única pendiente** en esta página (ya listada en `FASE_BARRA_UNICA_2026-10.md`).
- Muchos textos sin traducir en la lista, el editor y la barra de selección.

### 3.6 Arquitectura

- **Archivos sobre el límite del proyecto (300 líneas):** lista 710, modo predicación 710, entidad 732, detalle 628, servicio 603.
- **El sermón individual se lee con un mecanismo manual**, sin caché ni protección al cambiar de sermón; la lista usa otro. De ahí vienen E8 y el riesgo de que una respuesta tardía pise al sermón nuevo.
- **Menú de acciones, diálogo de borrar y chip de estado están duplicados** (tres copias del chip).
- **El resumen de la lista es un sermón con contenido vacío**, indistinguible del completo: guardarlo por error borraría el contenido. Hoy no ocurre.
- **La lista lee todos los sermones completos** en el servidor para recortarlos; sin paginación.
- **El servidor calcula «veces predicado» y la web lo descarta.**
- **La entidad copia a mano 32 campos en seis lugares**: cada campo nuevo es un riesgo de pérdida silenciosa.
- **El detalle viola las reglas de hooks** (30 excepciones toleradas en la línea base, todas por un `return` temprano).
- **Sin ninguna prueba:** el servicio de sermones (publicar, versionar, vincular, archivar, compartir), la compuerta de publicación, el resumen de la lista, los filtros.
- **Sin uso:** `SermonMetadataPanel`, `rich-text-editor`, `PassageQuickView`, `ExegesisCard`, tres archivos `.bak`.

## 4. Decisiones del fundador (2026-11-30)

| # | Decisión | Respuesta |
|---|---|---|
| D1 | El enlace compartido abre **sin cuenta**. | Sí: además sirve para mostrar la plataforma. |
| D2 | Un solo «Publicar»: cambia el estado del mismo sermón en todas partes; la copia queda solo para «Nueva versión». | Sí. |
| D3 | Quitar la pestaña «Estudios terminados» y la categoría de valores fijos. | Sí. |
| D4 | Resaltados y tamaño de letra guardados en la cuenta, para la tablet. | Sí (fase 5). |
| D5 | Nombre único: «Nueva versión para otra ocasión…». | Sí. |
| D6 | **Pedido nuevo:** al crear un sermón en blanco (escrito o conseguido fuera de Preach), poder asociarlo a una perícopa de un plan de serie ya hecho. | Sí: unidad 2.7. |

## 4b. Medición de producción (2026-11-30, solo lectura, agregados)

| Dato | Valor | Qué implica |
|---|---|---|
| Sermones / usuarios | 244 / 9 (uno tiene 213) | La lista sin paginar aguanta hoy; la fase 6.3 no es urgente. |
| Borradores con copia publicada | 41 (63 copias; **11 borradores con 2 o más copias**) | D2 necesita migración: 41 pares. Las copias repetidas vienen de re-publicar. |
| Publicado en sitio con asistente | 1 | El caso del hallazgo 3.3 existe, pero es uno. |
| `versionOf` | 3 | «Nueva versión» casi no se usa. |
| Compartidos (`isShared`) | 4 | Cambiar la regla de compartidos afecta a 4 enlaces; se mantienen con la función nueva. |
| Fecha programada / historial de predicación | 21 / 6 | La fecha existe en el modelo pero casi nadie la tiene: la fase 3.1 debe ofrecerla al crear. |
| Pasajes | 221 referencias; **206 (93 %) ya tienen forma libro capítulo:versículo**; 29 sermones sin pasaje | La fase 6.1 es una migración chica; lo que queda: «Daniel», «filemon», «hebreos 12 : 1-3», varias en una. |
| Categoría | 13 sermones (5 %) | Quitarla (D3) no pierde casi nada; se pasa a etiqueta. |
| `authorName: 'Pastor'` | 201 | Confirma el relleno de fábrica. |
| HTML en el contenido | 115 sermones; **0 con HTML peligroso**; ninguna etiqueta con atributos | Etiquetas usadas: `br` 1994, `sup` 220, `u` 96, `li` 60, `ul` 26, `h2`/`h3` 6, `em` 4, `strong`/`p` 2, `h1` 1. El saneado con esa lista blanca no rompe nada existente. |
| Tamaño del documento | p50 15 KB, p99 85 KB, máx. 107 KB | Lejos de 1 MB: la unidad 1.5 baja a «aviso simple». |
| Planes de serie | 10 planes, 57 perícopas, 18 con sermón, 39 sin sermón | Hay 39 perícopas donde D6 puede asociar un sermón hecho fuera. |

## 5. Plan propuesto

Seis fases. Cada fase es **un PR** con un commit por unidad, y cada unidad se puede probar en pantalla. El orden va de «lo que daña» a «lo que atrae». Antes de cada PR: pruebas, mutaciones y revisión adversarial.

### Fase 0 — Cerrar huecos y arreglar lo roto (S–M)

Nada de diseño nuevo. Solo lo que hoy falla.

| Unidad | Qué cambia | Cómo se prueba |
|---|---|---|
| 0.1 Permisos | El dueño de un sermón no puede cambiar (S1). El contenido se limpia antes de dibujarse (S2). | Pruebas de reglas; prueba con un sermón que trae `<script>` e `<iframe>`. |
| 0.2 Compartir | Función que sirve el sermón compartido con solo los campos públicos; se quita la lectura directa por `isShared` (S3, S4); el botón abre el diálogo (E1). Depende de D1. **Antes:** confirmar que la app de púlpito no lee sermones compartidos por esa regla. | Abrir el enlace en una ventana sin sesión. |
| 0.3 Vaciar campos | Desvincular, quitar serie, categoría y autor funcionan (E2). | Prueba de dominio + recorrido en la lista. |
| 0.4 Fechas | La fecha de predicación no se corre (E5). | Prueba con zona horaria de Santiago y de México. |
| 0.5 Lista | Borrado masivo solo sobre lo visible y con los títulos en la confirmación (E6); el filtro de estado no vacía las pestañas (E7); la lista se refresca tras borrar, archivar o editar (E8). | Pruebas de los filtros. |
| 0.6 Limpieza | Fuera los `console.log` (E11), los textos «AI» y «Modelo» (E12), los archivos sin uso y los `.bak`. | Línea base de i18n. |

### Fase 1 — No perder trabajo (M)

| Unidad | Qué cambia |
|---|---|
| 1.1 Guardado visible | Indicador «Sin guardar / Guardando… / Guardado hace 2 min» junto al botón; atajo ⌘S. |
| 1.2 Aviso al salir | Con cambios sin guardar, Volver, el menú, recargar y cerrar piden confirmación. |
| 1.3 Borrador local | Lo escrito se guarda en el navegador por sermón; si la pestaña se cierra, al volver ofrece recuperarlo. |
| 1.4 Conflicto | Si el sermón cambió en otro lado desde que se abrió, el guardado avisa y deja elegir (E4). El historial de predicación se agrega sin pisar. |
| 1.5 Tamaño | Mensaje propio si Firestore rechaza por tamaño (hoy el máximo medido es 107 KB). |

### Fase 2 — Un estado, un «Publicar», un menú (M–L)

| Unidad | Qué cambia |
|---|---|
| 2.1 Estado con reglas | Tabla de transiciones en el dominio (borrador → publicado → archivado, y vuelta); el editor deja de escribir el estado directo; pruebas del servicio. |
| 2.2 Un solo «Publicar» | Según D2. Incluye medir y migrar los pares borrador + copia. |
| 2.3 Lectura única del sermón | Detalle, edición y predicación leen el sermón con el mismo mecanismo con caché que la lista; desaparecen las 30 excepciones de hooks del detalle. |
| 2.4 Menú único | Un solo menú para tarjeta, fila y detalle: Predicar, Editar, Publicar, Archivar, Desarchivar, Nueva versión, Vincular, Exportar, Compartir, Borrar. Una sola ruta de predicación. |
| 2.5 Chip único | Un solo chip de estado, con los colores de la marca que cumplen AA, usado en lista, detalle y editor. |
| 2.7 Asociar a un plan (D6) | Al crear un sermón en blanco, y luego desde el detalle, elegir serie y perícopa del plan; el plan lo cuenta igual que uno hecho con el asistente. Solo perícopas libres, o reemplazar con confirmación. |
| 2.6 Borrar con cuidado | La confirmación nombra versiones, copia publicada y estudio; el borrado limpia lo dependiente en el servidor (E9). |

### Fase 3 — La lista sirve para el domingo (M–L)

| Unidad | Qué cambia |
|---|---|
| 3.1 Fecha de predicación | Editable en detalle y edición; visible en tarjeta y fila; orden «Próximos»; bloque «Este domingo» arriba. |
| 3.2 Tarjeta y fila nuevas | Mismo orden de lectura en ambas: pasaje arriba (en la tipografía bíblica de la marca), título, línea «Serie · Predicado el … / Editado hace …», estado a la derecha. Toda la tarjeta es un enlace real, con teclado. Sin carrusel de versiones. |
| 3.3 Búsqueda | Por título, pasaje y etiqueta, sin distinguir acentos. |
| 3.4 Qué falta | Indicador sobrio en tarjeta y detalle: sin fecha, sin pasaje, sin publicar, sin predicar. Se alimenta del «veces predicado» que el servidor ya calcula. |
| 3.5 Barra única y estados | Migración a la barra única a todo el ancho; esqueletos con forma de tarjeta; estado de error con «Reintentar»; «Limpiar filtros»; la vista elegida se recuerda. |
| 3.6 Selección en filas | Selección múltiple también en la vista de lista, visible en táctil. |
| 3.7 Por dentro | La página de la lista se parte (hoy 710 líneas); el clasificador «publicado / en curso / terminado» pasa al dominio con pruebas; tipo propio para el resumen. |

### Fase 4 — El detalle se lee como manuscrito (M)

| Unidad | Qué cambia |
|---|---|
| 4.1 Misma semántica que el impreso | Pasaje con referencia y filete lateral, extracto con atribución, frase destacada centrada. Sin emoji; referencias como enlaces. Usa los colores de pantalla de la marca, no los del papel. |
| 4.2 Cabecera | Serie, título más sobrio, pasaje y fecha de predicación (no la de edición). El estado aparece una sola vez. |
| 4.3 Barra del detalle | «Predicar» y «Publicar» a la vista; el resto en el menú único; todos los botones con nombre; título fijo que sí aparece; tamaño de letra recordado. |
| 4.4 Pasada AA | Modo oscuro, textos en el color correcto, botón destructivo, áreas táctiles de 44 px, foco visible. |
| 4.5 Origen | Enlaces «Ver estudio», «Ver trabajo exegético», «Ver borrador». Se quita la pestaña «Estudios terminados» (D3). |
| 4.6 Entrada | Las tarjetas y el manuscrito aparecen con un fundido corto y escalonado, solo en la primera carga, y nada si el sistema pide menos movimiento. |

### Fase 5 — Predicar y registrar (M–L)

| Unidad | Qué cambia |
|---|---|
| 5.1 Modo predicación seguro | Atajos que ignoran los campos de texto; cronómetro por reloj real; pantalla siempre encendida; «no encontrado» (E10). La página se parte (710 líneas). |
| 5.2 Registrar al terminar | Al salir del modo predicación ofrece registrar: fecha de hoy, duración del cronómetro, lugar recordado, ocasión. Editar y borrar entradas. Marca la perícopa del plan. |
| 5.3 Preferencias por sermón | Duración objetivo y tamaño de letra guardados. |
| 5.4 Resaltados en la cuenta | Según D4; coordina con la app de púlpito. |

### Fase 6 — Archivo de años (L)

| Unidad | Qué cambia |
|---|---|
| 6.1 Pasaje estructurado | Selector de libro, capítulo y versículos en lugar de texto libre; migración de lo existente. |
| 6.2 Filtros | Por libro, año, etiqueta, serie y «predicado o no»; orden canónico. |
| 6.3 Paginación | La lista deja de leer todos los sermones completos. |
| 6.4 Acciones en lote | Archivar, asignar serie y etiquetar varios a la vez. |
| 6.5 Serie y ocasión | Editables desde el sermón. |

## 6. Orden de trabajo

**Fase 0 y fase 1.** Son las que protegen datos y trabajo, y no dependen de decisiones de diseño. De la fase 0, solo la unidad 0.2 espera tu respuesta a D1.

Las fases 2 a 6 dependen de D2 a D5 y conviene que veas una maqueta de la tarjeta y del detalle antes de empezar las fases 3 y 4.

## 7. Lo que este informe no cubre

- No se recorrió nada en el navegador: los problemas de desborde en teléfono, doble scroll y modo oscuro son lectura de código.
- No se revisó a fondo la exportación a Word y PDF con contenido extremo, ni la página «Nuevo sermón», ni el asistente de pasos por dentro.
- No se midió cuántos sermones reales tienen copia publicada, pasaje en texto libre o enlace compartido: hace falta una lectura de producción (con tu permiso) antes de las fases 2 y 6.
