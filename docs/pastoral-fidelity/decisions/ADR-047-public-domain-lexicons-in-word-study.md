# ADR-047 — El estudio pastoral de palabra lee Abbott-Smith y el BDB, por el lema del texto

## Estado

`accepted` (decisiones D17–D22 de la fase 5d de confesiones, aprobadas por el fundador el 2026-12-06)

Completa el ADR-017 (adaptadores LSJ/BDB como stubs): el fallback ya no es un stub, pero tampoco pasa por esos adaptadores.

## Fecha

2026-12-06

## Contexto

El estudio pastoral de palabra (Fase 1.5, ADR-016) tiene dos llamadas: `identifyKeyWords` elige palabras del pasaje y **escribe su lema**; `analyzeWordPastorally` arma el análisis. Para el léxico solo había un curado de 50 entradas. Si la palabra no estaba, el asistente recibía un léxico vacío y el análisis quedaba rotulado `lsj` o `bdb`, aunque no se consultó ninguno (ADR-017 dejó esos adaptadores como stubs).

Medido sobre los 38 análisis guardados en producción (2026-05 a 2026-11):

- 31 de 38 no tuvieron léxico y quedaron rotulados `lsj`/`bdb`.
- El lema que escribe el asistente no sirve para buscar: «Κύριος» con mayúscula, «Ἰησοῦς Χριστός» (dos palabras), λυθήσονται donde el texto dice λυθήσεται, el lema יָרֵא donde se pedía la forma del texto.
- La auditoría de atribuciones acreditaba «curado» a todo estudio con análisis.

La fase 5c (#871) dejó en el hosting, como JSON estático, Abbott-Smith (NT, 1922, dominio público) y el BDB de Open Scriptures (1906; edición digital CC BY 4.0), con los mismos datos por capítulo que usa el analizador (MorphGNT y OSHB).

## Decisión

1. **El lema sale del texto (D17).** El servidor ubica la palabra en su versículo con los datos del analizador: por la forma; si no, por el lema dentro del versículo; si no, por la forma en el capítulo. La clave del léxico es el lema de MorphGNT o el Strong de OSHB. Si no se ubica, no hay léxico; nunca se busca por el lema que escribió el asistente.
2. **El asistente lee la entrada (D18).** Recibe la entrada en inglés (recortada a ~3.000 caracteres, en el límite de un sentido) con su rótulo: «entrada completa» o «ESQUEMA DE SENTIDOS (esta entrada no trae citas)», además de la glosa curada cuando existe. Reglas del prompt: todo en español, traducir y no copiar el inglés, los sentidos salen de la entrada, no atribuirle al léxico lo que no dice, no atribuirle citas a un esquema.
3. **El pastor ve la entrada (D19)** debajo del análisis, con el bloque de la ficha de palabra de la 5c.
4. **La fuente la pone el servidor (D20).** `lexiconSource` es `curated`, `abbott-smith`, `bdb` o `none`; `lexicon` registra el léxico leído (fuente, idioma, claves, lema, estado). Un análisis cuenta como lector de un léxico solo si trae `lexicon` (`consultedLexicons`). El estudio guarda `lexiconSources` al guardar el descubrimiento, y la auditoría acredita solo eso.
5. **Caché nueva (D21):** la clave pasa de `…__1.0.0` a `…__1.0.0+lex1` y, si se ubicó la palabra, lleva al final las claves del léxico (`…__1.0.0+lex1__κύριος`): la caché es compartida y la entrada depende del versículo que manda el cliente, así que un pedido con otro versículo no sirve ni pisa el análisis de otra palabra. Los análisis viejos siguen legibles por su id.
6. **Datos desde el hosting (D22):** `functions` lee los mismos JSON que el sitio (`LANGUAGE_DATA_BASE_URL`, por defecto `https://dosfilosapp.web.app/language-data/v1`), con caché en memoria por instancia y plazo (4 s por pedido, 8 s la lectura entera). Si falla, el análisis sigue sin léxico y **no se guarda en la caché**: el próximo pedido lo vuelve a intentar.
7. **El curado también por el lema del texto:** se busca primero por el lema ubicado y después por el del asistente, con un respaldo sin acentos ni mayúsculas («Κύριος» → κύριος). Si dos entradas curadas quedaran con la misma clave normalizada, esa clave no se usa.

## Alternativas consideradas

| Alternativa | Por qué descartada |
|---|---|
| Buscar por el lema que escribe el asistente | Medido: falla en mayúsculas, frases y formas equivocadas. Un léxico de otra palabra es peor que ninguno. |
| Resolver el lema en el cliente y mandarlo al servidor | La caché es compartida entre usuarios: un cliente podría guardar una entrada equivocada para todos. |
| Copiar los datos dentro de `functions` | Los capítulos del analizador pesan 67 MB; el hosting ya los sirve. |
| Usar `CompositeLexicon` de `infrastructure` | `functions` no importa los paquetes compartidos; ese código no lo usa nadie y su interfaz es síncrona. Se deja como está. |
| LSJ para el griego | Clásico, entradas enormes y CC BY-SA (D12): solo enlace a Logeion. |

## Consecuencias

### Positivas

- 38 de 38 análisis de producción habrían tenido su entrada (antes, 7).
- El pastor puede contrastar lo que resume el asistente con lo que dice el léxico.
- Las atribuciones dicen la verdad.

### Negativas

- El prompt crece (hasta ~3.000 caracteres): algo más de costo por análisis nuevo, despreciable al uso actual.
- El análisis depende de que el hosting responda; si no, sale sin léxico (como antes).
- Los análisis guardados con la clave vieja no se reusan.

### Neutrales

- Las funciones de léxico de `functions` son copia del dominio, con prueba de paridad.
- Los 31 análisis viejos rotulados `lsj`/`bdb` se dejan como están.
