# Confesiones y obras de dominio público: cargarlas de verdad

> **Estado:** fases 1 a 4 HECHAS y desplegadas (#864–#867, 2026-12-05): 1.258 secciones con nivel aprobado y 11 libros en la biblioteca de la plataforma. Fase 5: PROPUESTA en §8, espera D7–D11.
> **Rótulos:** **[medido]** = lo leí en producción; **[leído]** = lo leí en el código o en la fuente; **[supuesto]** = estimación mía.

---

## 1. Qué se quiere

El fundador pidió (2026-12-05) una revisión profunda: todo lo que falte y sea de dominio público (o de licencia abierta) se busca y se carga, listo para usarse. El sistema responde en el idioma del usuario aunque la fuente esté en inglés.

Hay **dos lugares** donde una confesión tiene que estar, y hoy no está en ninguno:

1. **La validación confesional** (el motor de tres testigos): lee la colección `confessions` y sus secciones con su nivel doctrinal (central / distintivo / abierto). Es lo que contrasta un sermón con el marco teológico.
2. **La biblioteca de la plataforma** (`__system__`): el texto como libro que todos ven, consultan y citan, como el JFB.

## 2. Inventario (producción, 2026-12-05)

**Validación confesional** [medido]: 14 confesiones en el catálogo; **solo 4 tienen texto** (17 secciones, todas «central»):

| Confesión | Secciones con texto |
|---|---|
| Credo Apostólico, Niceno-Constantinopolitano, Atanasiano, Definición de Calcedonia | 3 / 4 / 7 / 3 |
| Confesión de Westminster, Catecismo Menor, Catecismo Mayor | **0** |
| Confesión Belga, Catecismo de Heidelberg, Cánones de Dort | **0** |
| Confesión de Augsburgo | **0** |
| Schaff, *Creeds of Christendom* I–III (registros de referencia) | 0 (no llevan secciones) |

**No están ni en el catálogo** [leído]: Confesión Bautista de Londres (1689), Catecismo Bautista (Keach, 1693), Declaración de Savoy (1658), los 39 Artículos (1571).

Consecuencia: hoy la validación solo puede contrastar un sermón con los credos ecuménicos; nada distintivo de ninguna tradición (bautismo, pacto, iglesia, sacramentos, gracia) tiene texto contra el cual compararse.

**Biblioteca** [medido]: en la plataforma solo está el JFB. En la cuenta del fundador hay 8 fichas de la semilla de credos marcadas «fuente del sistema»: **sin texto, sin fragmentos, sin archivo** (no se pueden abrir ni consultar). Tres son las declaraciones de Chicago (derechos reservados: **no se cargan**).

## 3. Fuentes (verificadas)

| Fuente | Qué trae | Licencia | |
|---|---|---|---|
| **reformed-standards/compendium** (GitHub) | Westminster (Confesión 1647, Catecismos Menor y Mayor), 1689, Keach, Savoy, 39 Artículos, Belga, Heidelberg, Dort; además Segunda Helvética, Confesión Escocesa, *Abstract of Principles* (1858), Catecismo para niños, 95 tesis, los 4 credos | **Apache-2.0** (exige conservar su aviso de licencia) | [leído: licencia por la API de GitHub; Heidelberg es la traducción antigua de dominio público; la Confesión de Westminster es la de 1647] |
| Formato | YAML por capítulo / artículo / pregunta, **con los textos de prueba bíblicos de cada sección** en formato de referencia (OSIS) | | [leído] — los textos de prueba sirven directamente a la validación |
| **Confesión de Augsburgo** | No está en el compendium. *Triglot Concordia* (1921) en bookofconcord.org y Project Gutenberg #275 | Dominio público | [leído por el informe de fuentes; falta revisar el formato] |
| **Schaff, *Creeds of Christendom*** (CCEL) | Originales latinos y alemanes junto al inglés | Dominio público | CCEL bloqueó la descarga automática: **no verificado**. No hace falta para la primera carga. |
| **Léxicos** LSJ (Perseus/Logeion) y BDB (Open Scriptures) | XML en inglés | LSJ: **CC BY-SA 4.0** (atribución y misma licencia para versiones modificadas); BDB: **CC BY 4.0**, el propio proyecto lo declara «en progreso» | Propongo dejarlos para una fase aparte (§6). |

**Español:** no apareció **ninguna traducción al español de dominio público y digitalizada** de estas confesiones. Las que circulan (Peregrino, Chapel Library, CLIR, PCUSA, CRC) son ediciones modernas con derechos. Existen traducciones antiguas (Heidelberg de 1628, Westminster de Monterrey 1880) sin escaneo localizado. Lo español de dominio público que sí está escaneado (Usoz, *Reformistas antiguos españoles*, 1847–1880) son libros de doctrina, no estas confesiones, y solo como imagen.

## 4. Lo que propongo cargar

**A. Validación confesional** (`confessions` + secciones con nivel doctrinal):

| Documento | Estado hoy | Fuente | Tamaño aprox. |
|---|---|---|---|
| Confesión Bautista de Londres 1689 | falta en el catálogo | compendium | 32 capítulos, ~160 párrafos |
| Catecismo Bautista (Keach) | falta en el catálogo | compendium | ~114 preguntas |
| Confesión de Westminster (1647) | catalogada, sin texto | compendium | 33 capítulos, ~170 párrafos |
| Catecismo Menor de Westminster | catalogado, sin texto | compendium | 107 preguntas |
| Catecismo Mayor de Westminster | catalogado, sin texto | compendium | 196 preguntas |
| Declaración de Savoy | falta en el catálogo | compendium | 32 capítulos |
| Confesión Belga | catalogada, sin texto | compendium | 37 artículos |
| Catecismo de Heidelberg | catalogado, sin texto | compendium | 129 preguntas |
| Cánones de Dort | catalogados, sin texto | compendium | 4 capítulos, ~60 artículos y rechazos |
| 39 Artículos | falta en el catálogo | compendium | 39 artículos |
| Confesión de Augsburgo | catalogada, sin texto | Triglot 1921 | 28 artículos |

En total, unas **1.200 secciones** [supuesto, de los tamaños]. Cada una con su texto, su referencia (cap. 1.1, P. 21…) y sus textos de prueba.

**Nivel doctrinal:** la función que ya existe (`tagConfessionDoctrineLevels`) lo propone con el modelo rápido y deja cada sección «pendiente de revisión pastoral». El código estima menos de **US$1** para todo [leído]. La revisión es tuya en el panel de confesiones (ver D4).

**B. Biblioteca de la plataforma:** las mismas 11 como libros consultables y citables por todos, un libro por documento, un fragmento por sección, anclado a su referencia y a sus textos de prueba. Con la atribución del compendium (Apache-2.0) y `publiclyCitable: true`. Indexar ~1.200 secciones cuesta centavos de embeddings [supuesto] (Gemini es prepago: lo confirmo antes de correrlo). Las fichas vacías de la cuenta del fundador se reemplazan por estos libros (se borran con OK).

## 5. Fases

| Fase | Qué entra | Producción |
|---|---|---|
| **1. Textos en el código** (un PR) | Conversor del YAML del compendium al formato de secciones del sistema, con prueba de conteos y de textos de prueba; los 11 archivos de secciones; catálogo con las 4 que faltan, licencia y atribución; Augsburgo desde el Triglot. | No |
| **2. Carga** (con OK) | Desplegar → correr la carga de confesiones → proponer niveles doctrinales (menos de US$1) → verificar conteos en producción. | Escribe |
| **3. Tu revisión** | Panel de confesiones: revisar los niveles propuestos (ver D4). | — |
| **4. Biblioteca** (un PR + carga con OK) | Las 11 como libros de la plataforma, indexadas; borrar las fichas vacías. | Escribe |
| **5. Después** | Léxicos LSJ/BDB; Segunda Helvética, Escocesa, *Abstract of Principles*; buscar traducciones antiguas al español. | — |

## 6. Riesgos

1. **Traducción al español.** Al citar una confesión, el asistente traduce del inglés. Esa traducción es de Preach, no oficial: hay que decirlo así donde se muestre el texto («traducción de Preach del original inglés de 1647»).
2. **Creeds.json** (otra fuente en GitHub) etiqueta como «dominio público» traducciones modernas con derechos (Heidelberg canadiense, Belga CRC 1985). Por eso la base es el compendium, verificado.
3. **Los léxicos** tienen licencias que piden atribución y, en el LSJ, compartir igual las versiones modificadas: van en su propia fase, con decisión aparte.
4. **Revisión de niveles:** ~1.200 secciones es mucho para revisar a mano. Hay que priorizar (D4).

## 7. Decisiones del fundador

| # | Decisión | Recomendación (aprobada 2026-12-05) |
|---|---|---|
| D1 | ¿Qué documentos? | Los **11 del §4**. Las extras (Segunda Helvética, Escocesa, *Abstract of Principles*) en la fase 5. |
| D2 | ¿Idioma del texto cargado? | **El inglés original** (de dominio público). El asistente responde en el idioma del usuario y marca la traducción como de Preach. Si aparece una traducción antigua al español, se suma después. |
| D3 | Westminster: ¿la original de 1647 o la revisión americana de 1788? (difieren en los capítulos 20, 23 y 31: magistrado civil, sínodos) | **Las dos**, rotuladas: la de 1647 es la histórica; la de 1788 es la que usan las iglesias presbiterianas de América (PCA, OPC) y sus misiones en Latinoamérica. El compendium solo trae la de 1647: para la de 1788 falta confirmar una transcripción libre (el texto es de dominio público). Si solo una, la de **1647** ahora y la de 1788 cuando esté la fuente. |
| D4 | ¿Cómo revisas los niveles doctrinales? | El asistente propone; **revisas solo los «distintivos»** (donde las tradiciones difieren) y los «centrales» quedan aprobados salvo que veas algo. |
| D5 | ¿Las fichas vacías de tu cuenta (5 credos + SBL)? | **Borrarlas** cuando estén los libros de la plataforma. La de la SBL también: el Analizador ya usa el texto griego por otra vía. Las 3 de Chicago se quedan en tu cuenta (no se comparten). |
| D6 | ¿Léxicos LSJ y BDB? | **Fase aparte**, después. Están en inglés, el LSJ pide compartir igual lo modificado, y ya tienes léxicos en la Core. |

## 8. Fase 5: propuesta (2026-12-05)

Investigación del 2026-12-05. Las fuentes las leí abriendo el escaneo o el archivo, salvo donde dice [supuesto].

### 8.1 Lo que encontré

**Westminster, revisión americana de 1788** [leído: Schaff, *Creeds of Christendom* III (1877), archive.org `creedschristendo03scha`; primera impresión americana, Bradford, Filadelfia 1789, archive.org `const00pres`]. Se arma con nuestro texto de 1647 y **6 cambios**:

| Sección | Cambio de 1788 |
|---|---|
| WCF 20.4 | se quita «and by the power of the Civil Magistrate» |
| WCF 23.3 | sección reescrita (el magistrado no se mete en la iglesia; ninguna denominación preferida) |
| WCF 31.1 | se agrega que los oficiales de la iglesia convocan los sínodos |
| WCF 31.2 | se quita (el magistrado convoca sínodos); 31.3–5 pasan a 31.2–4 |
| WLC 109 | se quita «tolerating a false religion» |
| WLC 142 | «depopulations» pasa a «depredation» |

Ojo: lo que hoy confiesan la OPC y la PCA es **1788 + 1887 + parte de 1903**. En 1887 se quitó el final de 24.4 (los parientes de la esposa difunta). La OPC adoptó en 1936 dos cambios de 1903: el final de 22.3 (negarse a un juramento) y 25.6 (sin «Anticristo»). El texto de la OPC/PCA en la web tiene derechos («© OPC, All rights reserved»): sirve solo para cotejar.

**En español, de dominio público** [leído: archive.org]:
- *Doctrinas y reglamentos de la Iglesia Presbiteriana*, Monterrey 1880, traducción de H. C. Thomson. Trae la **Confesión de Westminster (texto americano de 1788)** y el **Catecismo Menor**, con los textos de prueba copiados enteros. Es la primera traducción al español que encontramos. El OCR se lee, pero tiene errores en casi cada renglón («Auuque», «tierapos», «6» por «ó», «dei» por «del») y está en la ortografía de 1880 («salvacion», «vários»).
- Hodge, *Comentario de la Confesión de fe de Westminster*, México 1897, traducción de Plutarco Arellano. Copia cada sección de la Confesión y sirve de **segundo testigo** para corregir la de 1880.
- *La liturgia ynglesa*, Londres 1715 (Alvarado). Trae los **39 Artículos**, pero con un OCR muy malo (ſ larga, dos columnas).
- Heidelberg en español (1628): sin escaneo. Belga, Dort, 1689, Helvética y Escocesa: no apareció nada antiguo. Ninguna traducción moderna tiene licencia abierta.
- Dominio público en EE. UU. por ser anteriores a 1931. En México depende de la fecha de muerte de los traductores [no verificado].

**Más textos del compendium** [leído]: la **Confesión Escocesa** (1560, en ortografía modernizada, con textos de prueba) y el ***Abstract of Principles*** (1858, bautista del sur, 20 artículos). La **Segunda Helvética** del compendium **no dice de qué traducción es**, y su redacción coincide con la que circula como la del *Book of Confessions* de la PC(USA) (con derechos) [supuesto, por coincidencia de texto]. **No se carga** hasta identificarla. Hay traducciones de dominio público (Owen Jones 1865; Jeremiah Good 1873), pero falta encontrar un escaneo legible.

**Léxicos** [leído: GitHub y código]:
- **LSJ:** la mejor fuente es la de Logeion (helmadik/LSJLogeion): 112.315 entradas en griego Unicode, licencia CC BY-SA 4.0, con atribución a Perseus y Logeion. La versión de gcelano es no comercial y no sirve.
- **BDB:** el de Open Scriptures es CC BY 4.0, pero **solo 560 de 11.845 entradas están completas**; el resto son esquemas o definiciones breves. Existe un BDB completo (eliranwong), pero de origen dudoso.
- **En la plataforma:** los adaptadores `LsjLexiconAdapter` y `BdbLexiconAdapter` **existen y siempre devuelven vacío** (esperaban «el dato real después del lanzamiento»). Además el código dice que el LSJ es «dominio público», y no lo es: el texto digital es CC BY-SA (`aggregateLexiconAttributions.ts:42`).
- **Cargar el LSJ como libro** daría unos 115.000 fragmentos, 90.000 de ellos de menos de 200 caracteres: ensuciaría todas las búsquedas. Va mejor como **consulta por lema en la ficha de palabra**, sin vectores y sin costo.

### 8.2 Propuesta: tres PR, en este orden

| Etapa | Qué entra | Producción |
|---|---|---|
| **5a** | Westminster americana en inglés (Confesión y Catecismo Mayor; los 6 cambios de 1788 desde Schaff), la Confesión Escocesa y el *Abstract of Principles*. Validación y biblioteca, como las 11. Los niveles de las secciones iguales a 1647 se copian; el asistente propone solo los de las secciones nuevas. Arreglo de la atribución equivocada del LSJ y el BDB. | Carga + niveles (centavos) |
| **5b** | **Westminster en español** (Confesión y Catecismo Menor, Thomson 1880). El asistente relee las páginas escaneadas (no el OCR); luego se coteja con el OCR y con Hodge 1897, y lo que no coincide se marca para tu revisión. Se carga como libro y como texto en español de cada sección, junto al inglés. | Lectura del escaneo (menos de US$1) + carga |
| **5c** | **Léxicos en la ficha de palabra:** LSJ (Logeion) por lema griego, BDB (Open Scriptures) por número de Strong, con su atribución y licencia en el bloque. Sin vectores. | Datos en el repo o Storage, sin costo de modelo |

Fuera por ahora: la Segunda Helvética (traducción no identificada), los 39 Artículos en español de 1715 (OCR muy malo, poco uso) y el BDB completo de origen dudoso.

### 8.3 Decisiones del fundador

| # | Decisión | Recomendación |
|---|---|---|
| D7 | ¿Qué texto americano de Westminster? | **El que confiesan hoy la OPC y la PCA** (1788 + 1887 + 22.3 y 25.6 de 1903), con una nota en cada sección cambiada que diga el año. Es el que usan las iglesias y misiones presbiterianas en Latinoamérica. |
| D8 | Español de 1880: ¿ortografía original o actual? | **Acentos y ortografía actuales** («salvación», no «salvacion»), sin tocar palabras ni sintaxis. Se rotula «Thomson 1880, ortografía actualizada por Preach». |
| D9 | Español: ¿quién revisa lo dudoso? | Tú, solo las diferencias que no resuelvan el escaneo y Hodge juntos [supuesto: unas decenas]. |
| D10 | ¿Léxicos ahora (5c) o después de 5a y 5b? | **Después.** 5c es otra superficie (la ficha de palabra del analizador) y merece su propio plan corto. |
| D11 | ¿Segunda Helvética? | **Esperar** a identificar la traducción o encontrar la de Owen Jones (1865) legible. |

### 8.4 Estado de 5a (2026-12-05)

Hecho en la rama `feat/confesiones-5a`:

- **Westminster americana** (`westminster-confession-american`, 171 secciones; `westminster-larger-catechism-american`, 196). Se arma desde el texto de 1647 con los cambios escritos en `scripts/confesiones/revisionAmericana.ts`; cada cambio exige encontrar el texto de 1647 tal cual. Tres clases:
  1. **Enmiendas de 1788**, con el texto de la impresión de Filadelfia de 1789 y los textos de prueba nuevos de Schaff: 20.4, 23.3, cap. 31 (el 31.2 de 1647 sale; 31.3–31.5 pasan a 31.2–31.4), Catecismo Mayor 109.
  2. **Variantes de palabra de 1789 que la OPC conserva** (criterio: 1789 y la OPC leen igual contra 1647; no la pura ortografía): 5.5, 7.3, 9.1, 16.6, 20.4 «powers», 21.1, 21.5 «special», 22.7, 27.2; Catecismo Mayor 3, 96, 132, 142, 190. Las de 1789 que la OPC no sigue (1.9 «may», 25.2…) no entran. Las que la OPC lee distinto y 1789 no (13.1 «once», 9.2 «was»…) son de la edición de 1647 que usa la OPC: tampoco entran.
  3. **Lo posterior** (24.4 en 1887; 22.3 en 1903; 25.6 sin «Anticristo»): solo se quitan frases de 1647. Sin fuente de dominio público en mano, solo cotejo con el texto actual de la OPC.
  Cada sección cambiada lleva una nota (campo nuevo `note`) que dice cuál clase y qué cambió.
- **Confesión Escocesa** (26 capítulos, con textos de prueba) y **Abstract of Principles** (20 artículos).
- La validación busca en 13 confesiones (no en las americanas, que repetirían a 1647): 17 + 13 × 5 = 82, tope 85. Versión de la selección `s3`.
- Atribución del LSJ (CC BY-SA 4.0) y del BDB (texto de 1906 de dominio público, edición digital de Open Scriptures CC BY 4.0) corregida.
- Revisión adversarial: encontró «powers», «special» y la puntuación de 1789 en 23.3/31.1; el cotejo completo con la OPC sacó el resto de la clase 2.
- Hallazgo: en el compendium, el Catecismo Mayor 109 no trae los textos de prueba de «tolerating a false religion» y las claves van corridas en uno. El Catecismo Mayor del compendium además moderniza verbos («delivers» por «delivereth»): afecta igual a 1647 y no se toca aquí.

Después del merge y el despliegue, en este orden y con tu OK:
1. «Ingest CORE v1».
2. `copiarNiveles.ts --aplicar` (157 + 190 secciones heredan nivel y revisión de 1647). Tiene que ir ANTES del paso 3.
3. «Tag con LLM» (quedan 14 + 6 secciones americanas y las 46 de la Escocesa y el Abstract) y tu aprobación de esas 66.
4. Carga de los 4 libros.
5. Borrar las validaciones guardadas (`witnessResults`) creadas entre el despliegue y el paso 4: se hicieron sin la Escocesa ni el Abstract y la caché no las renueva.

### 8.5 Estado de 5b (2026-12-05)

En la rama `feat/confesiones-5b`:

- **Fuente:** *Doctrinas y reglamentos de la Iglesia Presbiteriana* (Monterey: Tipografía del Comercio, 1880), archive.org `doctrinasyreglam00west`. La portada dice «traducidos del inglés por H. C. Thomson»; el Catecismo Menor va aparte, después del nombre, así que no se le atribuye a Thomson. La Confesión es el texto americano de 1788 (23.3 americano, cap. 31 con 4 secciones): calza sección por sección con `westminster-confession-american`.
- **Hallazgo que cambia el plan:** Hodge 1897 (Arellano) es **otra traducción**, no la de Thomson («por lo que» contra «por cuya razón», «Santas» contra «Sagradas»). No sirve de segundo testigo palabra por palabra. Se reemplazó por dos lecturas independientes del escaneo (dos lectores distintos), cotejadas palabra por palabra; los 113 desacuerdos se decidieron sobre la imagen ampliada. Ganó la 1.ª lectura en 87; la 2.ª en 25 (21 de ellas, comas con la cola gastada que se veían como punto).
- **Capas, cada una a la vista:**
  1. `data/es/thomson-1880-diplomatico.json`: lo impreso, con su ortografía y sus erratas.
  2. `scripts/confesiones/ortografiaActual.ts`: 37 erratas de imprenta corregidas una por una («honbres», «Crito», «Las sacramentos», «habido» por «habiendo», «todos su consejos» → «sus»…). **Criterio:** se corrigen letras mal compuestas, incluida la concordancia a la que le falta o sobra una letra; **no se agregan ni se quitan palabras** (1.10 queda sin el «es» que parece faltar; Q96 conserva «por la "La Cena del Señor"»); lo dudoso queda como está (8.3 «santificada y ungido»); de puntuación, solo el punto que falta en 2.2. Reglas fijas («á/ó» sueltas, «-ion» → «-ión», «El» pronombre → «Él», salvo en títulos); tabla de formas («fé» → «fe», «tambien» → «también», «muger» → «mujer»; nombres de libros de 1.2 solo en su ortografía: «Ageo», no «Hageo»; «Ester», «Rut», «Miqueas», «Malaquías»); 4 acentos que dependen del sentido en un lugar preciso («a qué hora», «cómo», «cuáles», «A quien»). «mas» es «pero» en 11 lugares listados; en los otros 54, «más».
  3. `scripts/confesiones/thomson1880.ts`: quita las llamadas a los textos de prueba y lo que suprimieron 1887 (24.4) y 1903 (22.3, 25.6), con nota, como el inglés.
  Una prueba exige que cada palabra de 1880 (ya con las erratas corregidas) sea, sin tildes, la de hoy o su forma en la tabla; otra, que ninguna errata agregue o quite palabras. Mutaciones: 10 de 10 detectadas.
- **Dónde aparece:** cada sección de la Confesión americana y del Catecismo Menor lleva `es` (texto, título, pregunta/respuesta, nota) en Firestore; el admin lo muestra bajo el inglés. Dos libros nuevos en la biblioteca: «Confesión de fe de Westminster (Monterey, 1880)» (`pd-westminster-confession-es`, cita «CFW 1.1») y «Catecismo Menor de Westminster (Monterey, 1880)» (`pd-westminster-shorter-catechism-es`, «CMW P. 1»), con los textos de prueba de la edición inglesa en nombres españoles.
- **Para tu revisión (D9):** la lista de erratas de `ortografiaActual.ts` (`ERRATAS`) y su criterio; las 11 «mas» = «pero» (`MAS_ES_PERO`); «Ageo/Ester/Rut»; lo que queda como está impreso (1.10 sin «es», 8.3 «santificada y ungido», Q96 «por la "La Cena del Señor"»).

**Cerrada 2026-12-06:** #870 mergeado y desplegado. «Ingest CORE v1» escribió `es` en 171 + 107 secciones (niveles intactos). Los 2 libros en español están cargados e indexados (172 y 108 fragmentos). El catecismo no ancla fragmentos a pasaje, igual que el inglés («P. 1» no es capítulo.sección).

## 9. Plan corto de 5c: léxicos en la ficha de palabra (2026-12-06; D12–D16 aprobadas; CERRADA: #871 mergeado y desplegado, vista en producción por el fundador)

D10 pidió un plan propio. Todo lo de abajo está **medido** sobre los archivos de las fuentes (scratchpad), salvo donde dice otra cosa.

### 9.1 Qué hay hoy [leído en el código]

- La ficha de palabra (griego y hebreo) **no muestra ningún léxico**. El griego trae el lema (MorphGNT), la frecuencia en el NT, la glosa de MACULA y el rango de sentidos que escribe el asistente; el hebreo, la raíz y una glosa que también escribe el asistente.
- `LsjLexiconAdapter` y `BdbLexiconAdapter` devuelven siempre vacío y nadie fuera de su carpeta los usa; el estudio pastoral de palabra usa su propio léxico curado de 50 entradas.
- La ficha es un registro de bloques (`fichaRegistro.ts`, `bloquesGriego.tsx`, `bloquesHebreo.tsx`) con prueba de paridad y tabla generada (`docs/FICHA_DE_PALABRA.md`): un bloque nuevo es una entrada más.
- Identificadores en el cliente: griego, el lema acentuado de MorphGNT («ἔχω»); hebreo, el Strong de OSHB con su letra («1254 a», «b/7225»).
- Los datos de consulta grandes ya se sirven como JSON estático por capítulo desde `public/language-data/v1/` (construido por `scripts/language-structure/build.mjs` con fuentes fijadas por SHA y licencias en `manifest.json`). Ese es el patrón a seguir.

### 9.2 Lo que cambió al medir

1. **Para el NT hay algo mejor que el LSJ: Abbott-Smith**, *A Manual Greek Lexicon of the New Testament* (1922). Dominio público, marcado TEI completo (proyecto translatable-exegetical-tools), 5.895 entradas, 1,5 MB de texto. Es un léxico **del NT**: da el sentido en el NT, cita pasajes y trae el equivalente hebreo de la LXX («ἀγάπη … in LXX for אַהֲבָה»; «δικαιόω … in LXX chiefly for צדק pi., hi.»). Cubre prácticamente todos los lemas de MorphGNT: 88 % de las palabras por la tabla del proyecto, y el resto (αὐτός, ἐγώ, εἰμί, ἅγιος…) son solo un formato de clave («ἅγιος|G40») fácil de leer.
2. **El LSJ es clásico y pesado.** Cubre el 97,5 % de las palabras del NT (con alias simples: -ομαι → -ω, γιν → γιγν), pero sus entradas son de griego clásico y enormes (λόγος 32 KB, ἐπί 31 KB; 6,2 MB solo para los lemas del NT), y su licencia CC BY-SA obliga a publicar igual lo modificado. Propuesta: **un enlace «Ver en el LSJ (Logeion)»** por lema, sin copiar el texto.
3. **El BDB de Open Scriptures es más usable de lo que decía §8 («solo 560 completas»).** Por estado: `done` 560 y `ref` 2.312 son entradas completas con citas; `base` 6.395 traen el **esquema de sentidos** del BDB sin citas (אָמַר: «utter, say; Qal say, say in the heart (= think), promise, command; Niph. be said…»; חֶסֶד: «goodness, kindness… lovingkindness in condescending to the needs of his creatures»); `made` 2.123 son remisiones «v. X». Medido por frecuencia en el AT: el 93 % de las palabras cae en entradas `base`, el 6,6 % en completas. Sirve, siempre que la ficha diga cuál de las dos es.
4. **Los homógrafos se resuelven bien.** El Strong simple choca (1254 = «crear» y «engordar»; 2617 = «bondad» y «vergüenza»), pero OSHB marca «1254 a» y el `AugIndex` del mismo proyecto lleva cada letra a su entrada exacta.

### 9.3 Decisiones para el fundador

| # | Pregunta | Recomendación |
|---|---|---|
| D12 | ¿Léxico griego en la ficha? | **Abbott-Smith** (texto completo, dominio público). LSJ solo como enlace a Logeion. |
| D13 | ¿BDB con entradas incompletas? | **Sí**, con rótulo honesto: «Entrada completa» o «Esquema de sentidos (sin citas)»; las remisiones «v. X» se siguen solas. |
| D14 | ¿Dónde viven los datos? | **JSON estático** en `public/language-data/v1/lexicon/` (repartido por letra, se baja solo lo que se abre), generado por script desde fuentes fijadas por SHA, con licencias en el manifiesto. Sin Firestore, sin vectores, sin costo de modelo. |
| D15 | ¿Idioma? | **En inglés, tal cual**, con el rótulo «(en inglés)». Traducir sería costo de modelo y riesgo de fidelidad; queda para después si hace falta. |
| D16 | ¿También en el estudio pastoral de palabra (el asistente)? | **Después (5d).** Cambia lo que lee el asistente; toca la política de citas (`docs/pastoral-fidelity/`). 5c es solo lo que ve el pastor. |

### 9.4 Unidades (un PR, un commit por unidad)

1. **Datos:** script que baja Abbott-Smith y HebrewLexicon en un SHA fijo y escribe los JSON por letra (entrada en HTML mínimo y seguro, estado, remisión seguida, Strong aumentado → entrada). Pruebas: cobertura de los lemas de MorphGNT y de los Strong de OSHB, homógrafos 1254 a/b y 2617 a/b, remisiones, ninguna etiqueta fuera de una lista blanca.
2. **Ficha griega:** bloque «En el léxico» en «La palabra»: los primeros renglones de Abbott-Smith y «Ver entrada completa»; enlace a Logeion; atribución debajo.
3. **Ficha hebrea:** el mismo bloque con el BDB y su rótulo de estado; atribución a Open Scriptures (CC BY 4.0).
4. **Créditos:** atribución de los léxicos en los analizadores (hoy el tutor de hebreo no tiene ninguna) y corrección del texto de los adaptadores.

Costo: cero de modelo; unos 5 MB estáticos más en el hosting. Riesgo principal: las abreviaturas de los léxicos («Jo», «cl.», «c. acc.») son de especialista; un glosario corto puede ir después.

### 9.5 Lo que se hizo (2026-12-06) [medido]

- **Fuentes fijadas:** Abbott-Smith `translatable-exegetical-tools/Abbott-Smith@8c00cb24` (TEI + tabla de MorphGNT); BDB `openscriptures/HebrewLexicon@21c9add1` (BrownDriverBriggs, LexicalIndex, AugIndex). Script: `scripts/language-structure/lexicons.mjs`.
- **Formato:** no HTML. Cada entrada es una lista de partes (nivel de sentido, número) con tramos tipados (glosa, griego, hebreo, cursiva, binyan, cita con OSIS); la ficha los dibuja como texto, así no hay HTML que sanear.
- **Reparto:** griego por las **dos** primeras letras sin acentos (284 archivos; el mayor pesa 52 KB comprimido; por una sola letra, «α» pesaba 161 KB); hebreo por Strong/500 (18 archivos). Total 6,7 MB sin comprimir. Griego 6.465 claves → 5.895 entradas; hebreo 9.299 claves → 8.834 entradas.
- **Cobertura** sobre todas las palabras de los capítulos que usa el analizador: NT 99,99 % (faltan 6 lemas que Abbott-Smith no trae: ῥάπισμα, μόδιος, συγκαθίζω, καθοπλίζω, κατάβασις, καθοράω; la ficha lo dice y deja el enlace al LSJ); AT 99,99 % (11 Strong sin entrada). 10 alias griegos verificados (ἀποκρίνομαι → ἀποκρίνω, σῴζω → σώζω…).
- **Corrección a 9.2.3:** resolviendo cada Strong con su letra (no por frecuencia aproximada), el **98,8 %** de las palabras del AT cae en «Esquema de sentidos» y el 1,2 % en «Entrada completa». El rótulo honesto de D13 importa más de lo previsto.
- **Hebreo:** cada palabra lleva ahora `oshbLemmas` (los lemas de OSHB de sus tokens), también en análisis guardados (se calcula al leer).
- **Créditos:** atribución de Abbott-Smith en el analizador griego; el tutor de hebreo, que no tenía ninguna, ahora acredita WLC, OSHB, MACULA Hebrew y BDB. Las atribuciones de los adaptadores ya se habían corregido en #869; aquí solo su comentario (5d).
- **Revisión adversarial (13 hallazgos, todos corregidos):** comentarios del marcado que se veían como texto («!-- typed="DSAW"…», 275 entradas griegas, entre ellas ἄνεμος); ids del BDB mostrados como hebreo («id. [a.be.ad]», 177); notas del transcriptor; remisiones «v. X» que la fuente marca `done`/`ref` (791 אַשְׁבֵּעַ ahora lleva a שׁבע; solo si no hay definición ni citas: las «id. [X]» con citas quedan); arameo en letra hebrea; griego dentro del BDB; entidades hexadecimales; el árabe, siríaco y etíope que la edición digital no transcribió (pone el nombre del idioma) ahora va entre corchetes, «[Arabic]»; partes de pura puntuación. **Partículas:** las 5.977 palabras del AT que son solo לְ, בְּ, מִן… (לוֹ, לָהֶם, מִמֶּנּוּ) no tenían entrada; ahora tienen la de la partícula (archivo `he/particulas.json`). El rótulo pasó a «Esquema de sentidos» con la explicación **visible** (no en un `title`), porque 131 de esas entradas sí traen algunas citas. La ficha ya no muestra un instante la entrada de la palabra anterior. Las pruebas de la ficha leen ahora el léxico real.
- **Pruebas:** 30 mutaciones (15 + 15 de las correcciones), 30 muertas. Recorrido en navegador (claro, oscuro, móvil, español); el índigo de la marca como texto chico daba 2,4:1 en oscuro y se cambió por el token `primary-text` (6,35:1).


## 10. Plan corto de 5d: los léxicos en el estudio pastoral de palabra (2026-12-06; D17–D22 APROBADAS; #872 mergeado y desplegado 2026-12-06)

D16 lo dejó para después: aquí el asistente **lee** el léxico, no solo el pastor. Lo de abajo está leído en el código o medido sobre los 38 análisis guardados en producción (lectura, sin escribir nada).

### 10.1 Qué hay hoy [leído en el código]

- El estudio pastoral de palabra (paso 3 del asistente de sermón, con las banderas `pastoral_fidelity_flow` + `pastoral_word_study`) tiene dos llamadas: `identifyKeyWords` elige 5–8 palabras del pasaje y **escribe su lema**; `analyzeWordPastorally` arma el análisis (glosa, rango, función en el versículo, resonancias, peso teológico).
- Para el léxico, `analyzeWordPastorally` solo mira el **léxico curado de 50 entradas** (copia en `packages/functions/src/data/`). Si la palabra no está, le pasa al asistente un léxico **vacío** y lo rotula `lsj` (griego) o `bdb` (hebreo), aunque no se consultó ninguno.
- `CompositeLexicon` y los adaptadores LSJ/BDB de `infrastructure` no los usa nadie: el servidor tiene su propio camino.
- El análisis se guarda en una caché compartida entre usuarios (`pastoralWordAnalyses/`, clave idioma + lema + pasaje + versión del curado `1.0.0`).
- El rótulo de fuente **no lo ve el pastor** ni entra al prompt del sermón; la auditoría de atribuciones (`aggregateLexiconAttributions`) acredita siempre «curado» por heurística.
- `functions` no importa `@dosfilos/domain`; lo compartido va como copia con prueba de paridad (así está `canonBiblico.ts`).

### 10.2 Lo medido [38 análisis de producción, 2026-05 a 2026-11]

1. **Uso bajo:** 38 análisis en seis meses (30 griegos, 8 hebreos). Costo de este cambio en modelo: despreciable.
2. **31 de 38 (82 %) no tuvieron léxico** y quedaron rotulados `lsj`/`bdb` sin haberlo consultado. Solo 7 estaban en el curado.
3. **El lema que escribe el asistente no es confiable para buscar:** «Κύριος» con mayúscula, «Ἰησοῦς Χριστός» (dos palabras), λυθήσονται donde el texto dice λυθήσεται, יָרֵא (lema) donde se pedía la forma del texto.
4. **Ubicando la palabra en el versículo con los datos del analizador** (`language-data/v1/{gr,he}/LIBRO/CAP.json`: forma del texto + lema de MorphGNT o Strong de OSHB): por la forma sin acentos ni puntuación se ubican **36 de 38**; las 2 restantes se ubican por **lema dentro del mismo versículo** (λυθήσεται → λύω; וַיִּירְאוּ → 3372 יָרֵא). **38 de 38** llegan a una entrada: Abbott-Smith en los 30 griegos (κύριος bien resuelto), BDB en los 8 hebreos (todas «Esquema de sentidos»).

### 10.3 Decisiones para el fundador

| # | Pregunta | Recomendación |
|---|---|---|
| D17 | ¿De dónde sale el lema que se busca? | **Del texto, no del asistente.** El servidor ubica la palabra en su versículo (primero por la forma; si no, por el lema dentro del versículo; en un rango, verso por verso) y usa el lema de MorphGNT o el Strong de OSHB. Si no la ubica, **no hay léxico** y lo dice; nunca se adivina por el lema que escribió el asistente. |
| D18 | ¿Qué recibe el asistente? | **La entrada del léxico como texto** (Abbott-Smith o BDB, en inglés, recortada a unos 3.000 caracteres conservando encabezado y primeros sentidos), además de la glosa curada cuando existe. Reglas nuevas en el prompt: los sentidos salen de la entrada; si es «Esquema de sentidos», el léxico no trae citas y no se le atribuyen; no se le atribuye al léxico nada que la entrada no diga (regla de citas de 07). |
| D19 | ¿Qué ve el pastor? | **La entrada real debajo del análisis**, con el mismo bloque de la 5c (plegado, «Ver la entrada completa», crédito). Así el pastor contrasta lo que destiló el asistente con lo que dice el léxico. |
| D20 | ¿Rótulo de fuente? | **Honesto:** el análisis guarda qué léxico se leyó de verdad (`curado`, `abbott-smith`, `bdb` o ninguno) con su clave. Los 31 análisis viejos rotulados `lsj`/`bdb` se dejan como están (nadie los muestra) y **no** cuentan como léxico consultado. La auditoría y la exportación acreditan solo lo que se leyó. |
| D21 | ¿Caché? | **Subir la versión** de la clave (`1.0.0` → `1.1.0`): las peticiones nuevas generan un análisis nuevo con léxico (una llamada rápida cada una; al uso actual, unas pocas al mes). Los análisis viejos siguen legibles para los estudios que ya los usan. |
| D22 | ¿Dónde lee el servidor los datos? | **Del mismo hosting que la ficha** (`language-data/v1/…`), con caché en memoria por instancia. Sin copia en `functions` (los capítulos pesan 67 MB). Si la lectura falla, el análisis sigue sin léxico y lo dice: nunca bloquea. |

### 10.4 Unidades (un PR, un commit por unidad)

1. **Ubicar y leer (functions):** del versículo al código de libro de los datos (copia del canon con prueba de paridad), ubicación de la palabra (forma → lema → rango), lectura del archivo del léxico y texto plano recortado. Pruebas con los 38 casos de producción como datos fijos, leídos de `public/` sin red.
2. **El análisis lo usa:** entrada en el prompt con sus reglas, `lexicon` en la salida (fuente, idioma, claves, lema, estado), rótulo honesto, versión de caché nueva. Pruebas: el prompt lleva la entrada; sin ubicación o con la red caída, el análisis sigue y dice «ninguno»; mutaciones.
3. **El pastor lo ve:** el bloque de léxico de la 5c debajo del análisis en `WordAnalysisPanel`; la auditoría (`PastoralSeedAuditPanel`) y la exportación acreditan Abbott-Smith o BDB solo si se leyeron.
4. **Documentación:** ADR-047 (léxicos de dominio público como entrada del estudio pastoral; el lema sale del texto) y nota en `07-citation-policy.md`.

Sin migración ni escritura en producción. Prueba con modelo real: **una** desde la interfaz, por el fundador, al final (Gemini es prepago). Riesgo principal: un prompt más largo podría hacer que el asistente copie inglés en la glosa; la regla pide español y la prueba lo revisa.

### 10.5 Lo que se hizo (2026-12-06, rama `feat/confesiones-5d`, 5 commits)

1. `75ce0759` ubicar y leer; `446ca098` el asistente lee el léxico; `6d72fd0c` panel y créditos; `dcdcd9f1` ADR-047 y nota de citas; `622054bc` correcciones de la revisión adversarial.
2. **Revisión adversarial: 12 hallazgos, 11 corregidos.** Palabras parecidas (ἓν/ἐν, פֶּרֶץ/פָּרַץ): forma exacta antes que la base, con desempate por lema. Un fallo del hosting quedaba guardado para siempre en la caché compartida: ahora `fallo` y no se guarda. Sin plazo de red: 4 s por pedido y 8 s la lectura. Artículo en una frase («ὁ λόγος»): cuenta el sustantivo. Lema del asistente mal escrito: prompt y salida usan el del texto. Curado: primero por el lema del texto, con respaldo normalizado. Cita sin versículo o con varias. Maqaf. La caché podía servir un análisis de otra palabra si el cliente mandaba otro versículo: el id lleva las claves ubicadas. Reglas del prompt sin contradicciones. Pruebas que faltaban.
3. **Aceptado (D20):** los estudios guardados antes de 5d ya no acreditan «curado» en la auditoría (la heurística por `wordAnalysisId` acreditaba aunque no se hubiera usado).
4. **Medido:** 38 de 38 casos de producción llegan a su entrada (antes 7). Suites verdes (domain 4334, application 693, infrastructure 816, functions 1360, mcp 25, web 2979, scripts 52); 15 mutaciones de los arreglos, todas mueren.
5. **Navegador (arnés local, Κυρίου y עַמֵּךְ):** escritorio, oscuro y móvil sin errores de consola; todo el texto pasa AA (el más justo, el pie de atribución: 4,57 claro, 6,63 oscuro).
6. **Falta:** OK del fundador para push y PR; tras desplegar, una prueba real desde la interfaz (Gemini es prepago).
