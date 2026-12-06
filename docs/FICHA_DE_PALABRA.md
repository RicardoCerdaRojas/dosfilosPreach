# Ficha de palabra — tabla de destino

> Generado desde los registros de bloques (`bloquesHebreo.tsx`, `bloquesGriego.tsx`). No editar a mano:
> `ACTUALIZAR_TABLA=1 npx vitest run tablaDestino` (en `packages/web`).

Cada fila es un bloque de la ficha: el dato, dónde estaba antes del rediseño, en qué sección queda, si entra en el resumen (tooltip y tarjeta) y de dónde sale.

## Hebreo (28 bloques)

| # | Bloque | Dato | Antes | Sección | Resumen | De dónde sale |
|---|---|---|---|---|---|---|
| 1 | `he.palabra` | La palabra (con morfemas en color) y su transliteración | tarjeta, tooltip, panel | Encabezado | sí | datos (OSHB, MorphGNT, MACULA o conteo propio) |
| 2 | `he.categoria` | Categoría (con su color; sin categoría, «partícula») | tarjeta, tooltip | Encabezado | sí | asistente |
| 3 | `he.verboDebil` | «Verbo débil» | tarjeta | Encabezado | — | asistente |
| 4 | `he.apertura` | «Apertura» narrativa (וַיְהִי) | tarjeta | Encabezado | — | regla |
| 5 | `he.oshb` | Sello de validación con OSHB (al tocarlo, código y correcciones) | tarjeta | Encabezado | — | datos (OSHB, MorphGNT, MACULA o conteo propio) |
| 6 | `he.traduccion` | Traducción en contexto (con respaldo: glosa, raíz…) | tarjeta, tooltip, panel | Encabezado | sí | asistente |
| 7 | `he.raiz` | Raíz, su transliteración y su significado | tarjeta, tooltip | La palabra | sí | asistente |
| 8 | `he.lexico` | Léxico (glosa) | tarjeta, tooltip | La palabra | — | asistente |
| 9 | `he.bdb` | Entrada del léxico (BDB, 1906), completa o esquema de sentidos |  | La palabra | — | datos (OSHB, MorphGNT, MACULA o conteo propio) |
| 10 | `he.ketivQere` | Ketiv y qere: lo escrito y lo que se lee |  | La palabra | sí | datos (OSHB, MorphGNT, MACULA o conteo propio) |
| 11 | `he.celdas` | Binyan, forma, tipo de raíz, persona, género, número, estado y valor temporal | tarjeta, tooltip | La forma | sí | asistente |
| 12 | `he.correccionesOshb` | Correcciones de OSHB (cada diferencia) | tooltip | La forma | — | datos (OSHB, MorphGNT, MACULA o conteo propio) |
| 13 | `he.pistas` | Cómo se reconoce: la forma (pistas) | tarjeta, tooltip, panel | La forma | — | asistente |
| 14 | `he.morfemas` | Morfemas, uno por uno (dagesh forte ◌ּ), y la guía de colores | tarjeta, tooltip, panel | La forma | — | asistente |
| 15 | `he.detectiveVerbo` | Detective del verbo (fuerte o débil) y su clasificación en Farfán | panel | La forma | — | asistente |
| 16 | `he.funcionInfinitivo` | Función del infinitivo | tarjeta, tooltip | Su función | sí | regla + asistente |
| 17 | `he.funcionParticipio` | Función del participio | tarjeta, tooltip | Su función | sí | regla + asistente |
| 18 | `he.funcionKi` | Función de כִּי | tarjeta, tooltip | Su función | sí | regla + asistente |
| 19 | `he.funcionVerbo` | Función del verbo finito (Arnold y Choi cap. 3), con el cohortativo por función |  | Su función | sí | regla + asistente |
| 20 | `he.funcionPreposicion` | Función de la preposición (Arnold y Choi §4.1) |  | Su función | sí | asistente |
| 21 | `he.wawDisyuntiva` | Waw disyuntiva (waw + no verbo) y su valor |  | Su función | sí | regla + asistente |
| 22 | `he.funcionSintactica` | Función sintáctica (texto del asistente) | tarjeta, tooltip, panel | Su función | sí | asistente |
| 23 | `he.quienHabla` | Quién habla y a quién | tarjeta, tooltip | En el contexto | — | regla |
| 24 | `he.articulo` | El sustantivo con artículo ya se nombró antes (posible artículo anafórico) |  | En el contexto | — | datos (OSHB, MorphGNT, MACULA o conteo propio) |
| 25 | `he.espejo` | Repetición en espejo de lemas (A B | B′ A′), dato del texto; puede ser un quiasmo |  | En el contexto | — | datos (OSHB, MorphGNT, MACULA o conteo propio) |
| 26 | `he.antepuesta` | Antepuesta al verbo | tarjeta, tooltip | En el contexto | — | datos (OSHB, MorphGNT, MACULA o conteo propio) |
| 27 | `he.explicacion` | Explicación pedagógica (con su formato) | tarjeta, panel | Para estudiar | — | asistente |
| 28 | `he.investigar` | Investigar la palabra paso a paso (detective) | tarjeta | Acciones | — | — |

## Griego (29 bloques)

| # | Bloque | Dato | Antes | Sección | Resumen | De dónde sale |
|---|---|---|---|---|---|---|
| 1 | `gr.palabra` | La palabra, su transliteración y su lema | tarjeta, tooltip | Encabezado | sí | datos (OSHB, MorphGNT, MACULA o conteo propio) |
| 2 | `gr.categoria` | Categoría | tarjeta, tooltip | Encabezado | sí | datos (OSHB, MorphGNT, MACULA o conteo propio) |
| 3 | `gr.palabraClave` | Insignia «Palabra clave» | tarjeta, tooltip | Encabezado | sí | asistente |
| 4 | `gr.traduccion` | Traducción en contexto | tarjeta, tooltip | Encabezado | sí | asistente |
| 5 | `gr.rango` | Rango semántico | tarjeta, tooltip | La palabra | — | asistente |
| 6 | `gr.lexico` | Entrada del léxico (Abbott-Smith, 1922) y enlace al LSJ |  | La palabra | — | datos (OSHB, MorphGNT, MACULA o conteo propio) |
| 7 | `gr.mismoLema` | El mismo lema otra vez en el versículo, con otra glosa en contexto (dato de MACULA) |  | La palabra | — | datos (OSHB, MorphGNT, MACULA o conteo propio) |
| 8 | `gr.frecuencia` | Frecuencia (NT, libro, palabra rara) | tarjeta, tooltip | La palabra | — | datos (OSHB, MorphGNT, MACULA o conteo propio) |
| 9 | `gr.composicion` | Composición de la palabra | tarjeta, tooltip | La palabra | — | asistente |
| 10 | `gr.nombre` | Nota sobre el nombre | tarjeta, tooltip | La palabra | — | asistente |
| 11 | `gr.celdas` | Tiempo, voz, modo, persona, caso, número, género, grado | tarjeta, tooltip | La forma | sí | datos (OSHB, MorphGNT, MACULA o conteo propio) |
| 12 | `gr.pistas` | Cómo se reconoce: la forma (pistas y su fuente) | tarjeta, tooltip | La forma | — | regla |
| 13 | `gr.funcionVerbo` | Función del verbo | tarjeta, tooltip | Su función | sí | regla + asistente |
| 14 | `gr.usoTiempo` | Uso del tiempo (indicativo) | tarjeta, tooltip | Su función | — | regla + asistente |
| 15 | `gr.caso` | Función del caso, su puente de traducción y la función sintáctica | tarjeta, tooltip | Su función | sí | regla + asistente |
| 16 | `gr.funcionSintactica` | Función sintáctica (texto del asistente) y puente de traducción | tarjeta, tooltip | Su función | sí | asistente |
| 17 | `gr.preposicion` | Régimen de la preposición | tarjeta, tooltip | Su función | — | regla |
| 18 | `gr.espejo` | Repetición en espejo de lemas (A B | B′ A′), dato del texto; puede ser un quiasmo |  | En el contexto | — | datos (OSHB, MorphGNT, MACULA o conteo propio) |
| 19 | `gr.apertura` | Vocativo al comienzo con imperativo o pregunta: señal de apertura de sección |  | En el contexto | — | datos (OSHB, MorphGNT, MACULA o conteo propio) |
| 20 | `gr.sentidoLouwNida` | Sentido de la preposición en el versículo (Louw-Nida, dato de MACULA) |  | Su función | — | datos (OSHB, MorphGNT, MACULA o conteo propio) |
| 21 | `gr.articulo` | Uso del artículo, su antecedente y la regla de anáfora | tarjeta, tooltip | Su función | — | regla + asistente |
| 22 | `gr.condicional` | Clase de la condicional y su valor (Wallace) |  | Su función | sí | regla |
| 23 | `gr.particulas` | Partículas y pronombre explícito | tarjeta, tooltip | Su función | — | regla + asistente |
| 24 | `gr.agencia` | Agencia (agente de la pasiva) | tarjeta, tooltip | Su función | — | regla + asistente |
| 25 | `gr.autos` | Uso de αὐτός | tarjeta, tooltip | Su función | — | regla + asistente |
| 26 | `gr.antepuesta` | Antepuesta al verbo | tarjeta, tooltip | En el contexto | — | datos (OSHB, MorphGNT, MACULA o conteo propio) |
| 27 | `gr.relaciones` | Relaciones con otras palabras | tarjeta, tooltip | En el contexto | — | asistente |
| 28 | `gr.significancia` | Significancia (palabra clave) | tarjeta, tooltip | Para estudiar | — | asistente |
| 29 | `gr.guardar` | Guardar hallazgo para el sermón | tarjeta | Acciones | — | — |
