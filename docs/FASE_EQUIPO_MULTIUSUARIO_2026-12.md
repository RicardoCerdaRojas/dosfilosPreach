# Plan Equipo: varios usuarios y una biblioteca común

> **Estado:** APROBADO por el fundador el 2026-12-04, con las recomendaciones de D1 a D9 (§6). Fase 0 en curso (PR #862). La fase 1 espera la validación con iglesias (D9, §8).
> **Rótulos:** **[leído]** = lo leí en el código; **[medido]** = lo leí en producción; **[supuesto]** = estimación mía sin medir.
> **Datos personales:** este documento no nombra a ningún usuario.

---

## 1. Qué se quiere

El fundador decidió (2026-12-04) que el plan Equipo (US$44,99 al mes) tenga **varios usuarios** que comparten **una biblioteca común**. Hoy se vende como una sola cuenta con más cuota, y el texto de los planes dice «Para quien estudia mucho…» hasta que esto exista.

La promesa, en una frase: **una iglesia o un equipo pastoral paga una cuenta, sus pastores y maestros entran cada uno con su usuario, y todos consultan los mismos libros.**

## 2. Dónde estamos (el código, 2026-12-04)

| Tema | Hoy | |
|---|---|---|
| Miembros | `maxMembers` existe en el plan (1, o 5 en scripts viejos) pero **nadie lo aplica**. No hay colección de equipos, ni invitaciones, ni `equipoId` en ninguna parte. Hay una entidad `Organization` de relleno, sin repositorio. | [leído] |
| Propiedad de los datos | Todo es de UNA persona: sermones, series, proyectos, estudios, biblioteca, consultas. Las reglas solo conocen `isOwner` y `isSuperAdmin`; no hay «miembro de». | [leído] |
| Biblioteca | Cada libro (`library_resources`) y cada fragmento (`document_chunks`) llevan el `userId` de quien lo subió. El PDF vive en `users/{uid}/library/…` y Storage solo deja leerlo al dueño. Ya existe un segundo dueño, `__system__`, para la biblioteca de la plataforma: el navegador y el servidor unen «lo mío» + «lo de la plataforma». | [leído] |
| Cuotas | Todas por persona: el saldo de páginas, el de estudios, el contador de consultas y la suscripción viven en `users/{uid}`. No hay ninguna bolsa compartida. Al procesar un libro se cobra a quien lo subió. | [leído] |
| Cobro | Stripe ata la suscripción a un solo usuario (`firebaseUID` en la metadata). | [leído] |
| Borrar una cuenta | Borra toda su biblioteca: libros, fragmentos y PDFs. No hay traspaso. | [leído] |
| Pagos reales hoy | 0 suscripciones pagas; ninguna cuenta en Equipo pagando. | [medido 2026-12-01] |

**Hallazgo de seguridad que hay que cerrar ANTES** (§5, fase 0): la función que busca fragmentos (`retrieveChunks`) solo rechazaba que alguien pidiera el `userId` de otro. Llamada con solo los ids de los libros, o sin filtro, buscaba en los fragmentos de **todos** los usuarios y devolvía su texto. El arreglo está listo en la rama `fix/retrieve-chunks-dueno` (probado, sin subir), esperando el OK del fundador.

## 3. El diseño propuesto

### 3.1 El equipo

- Una colección nueva `equipos/{equipoId}`: nombre, titular (quien paga), miembros con su rol y la fecha en que entraron, y el máximo de miembros del plan.
- **Roles en la versión 1:** *titular* (paga, invita, quita, ve el uso) y *miembro*. Un rol intermedio («administrador») puede venir después.
- Cada usuario tiene a lo sumo un equipo: `users/{uid}.equipoId`.

### 3.2 Invitar y entrar

- El titular invita por correo desde una página nueva, **«Tu equipo»**, en Ajustes.
- La invitación es un enlace con un token que caduca en 7 días y sirve una sola vez. Quien la recibe entra con su cuenta (o la crea) y acepta.
- El titular puede quitar a un miembro; el miembro puede salir.

### 3.3 El acceso de cada miembro

- `derechoEfectivo` gana una situación nueva, **«equipo»**: mientras la suscripción del titular esté vigente (o en prueba), cada miembro tiene el plan Equipo.
- Si el titular deja de pagar, todos pasan al acceso esencial, con la misma gracia de 7 días que ya existe para los pagos fallidos.

### 3.4 La biblioteca común

- Al subir un libro, el miembro elige **«Solo para mí»** o **«Para el equipo»**. Lo del equipo lleva `equipoId` en el libro y en sus fragmentos.
- Quién lo lee:
  - **Navegador:** las reglas ganan un `esMiembro(equipoId)` que mira el documento del equipo.
  - **Servidor:** la recuperación ya une «lo mío» + «lo de la plataforma»; se le suma «lo de mi equipo».
  - **Visor del PDF:** el archivo sigue en la carpeta de quien lo subió. Storage lo deja leer a los miembros mirando el equipo, o se sirve con un enlace firmado. Lo decido al construir, con prueba en el emulador.
- **Hace falta un índice vectorial nuevo** (`equipoId` + `embedding`), igual que los que ya existen por `userId` y por `stores`.
- **Los estudios y papers** que citan un libro del equipo siguen funcionando para quien los creó, mientras siga en el equipo.

### 3.5 Las cuotas

- **Biblioteca y páginas de procesamiento:** una sola bolsa del equipo (200 libros; 5000 páginas y 300 escaneadas al mes). Se cobra al equipo, no a quien sube.
- **Consultas y estudios:** ver D2 (§6).

### 3.6 El cobro

- La suscripción de Stripe queda en el titular, como hoy. El webhook, al activar o renovar, recarga la bolsa del equipo en vez de la de una persona.
- Los asientos extra (si se venden) vendrían después, con cantidad en Stripe.

### 3.7 Lo que NO entra en la versión 1

- Compartir sermones, series o estudios con el equipo: cada miembro conserva su trabajo privado, como hoy. Puede venir en la versión 2.
- Edición conjunta, comentarios entre miembros, roles finos.
- Más de un equipo por usuario.

## 4. Riesgos

1. **Derechos de autor (el más serio).** Hoy la biblioteca se justifica como «estudio personal» de libros que el pastor compró (FAQ del landing). Compartir el PDF de un libro comprado por una persona con cinco es distribuirlo. Por eso el diseño pide que **quien sube «Para el equipo» declare que el equipo tiene derecho a ese ejemplar** (por ejemplo, el libro es de la iglesia o tiene licencia institucional), y deja «Solo para mí» como opción por defecto. Conviene que el texto legal lo revise alguien con criterio jurídico antes de lanzar.
2. **Demanda sin medir.** No hay ningún pago real todavía. Construir multi-usuario es la función más grande desde el relanzamiento [supuesto: 4 a 6 PRs, varias semanas]. Recomiendo validarla primero con 1 o 2 iglesias de la red del fundador (§6, D9).
3. **Reglas y consultas.** Firestore no admite «lo mío O lo de mi equipo» en una sola consulta vectorial; hay que hacer una consulta por alcance y unir (el servidor ya lo hace con «lo mío» + «plataforma»). Es más lecturas por búsqueda [supuesto: una consulta más].
4. **La regla de `__system__`** (pendiente desde 2026-11-23): hoy el navegador puede leer todo fragmento de la plataforma sin mirar si es citable. No afecta mientras solo haya libros de dominio público, pero el mismo patrón no puede copiarse para los equipos.

## 5. Fases propuestas (una fase = un PR, un commit por unidad)

| Fase | Qué entra | Visible |
|---|---|---|
| **0. Seguridad** | El arreglo de `retrieveChunks` (listo) y la regla de `__system__` con `publiclyCitable`. | No |
| **1. Equipo e invitaciones** | Colección `equipos`, invitación por correo con token, aceptar, salir, quitar; `derechoEfectivo` con la situación «equipo»; página «Tu equipo»; reglas y pruebas en el emulador; el borrado de cuenta del titular y de un miembro. | Sí |
| **2. Biblioteca común** | «Solo para mí / Para el equipo» al subir, con la declaración de derechos; `equipoId` en libros y fragmentos; reglas `esMiembro`; recuperación por alcance (mío + equipo + plataforma); índice vectorial; visor del PDF para miembros; qué pasa con los libros de quien sale (D4). | Sí |
| **3. Cuotas y cobro** | Bolsa del equipo (páginas, libros y lo que decida D2); webhook que recarga al equipo; avisos de uso al titular. | Sí |
| **4. Copy y medición** | Planes y landing: «Para equipos ministeriales» (opción A del 2026-12-04); fila del embudo para equipos; correo de bienvenida al miembro invitado. | Sí |

## 6. Decisiones del fundador

| # | Decisión | Recomendación (aprobada 2026-12-04) |
|---|---|---|
| D1 | ¿Cuántos usuarios incluye Equipo? | **5, contando al titular** (es lo que decían los scripts viejos). Asientos extra, después. |
| D2 | Consultas y estudios: ¿bolsa del equipo o cupo por persona? | **Bolsa del equipo con tope por persona** (por ejemplo, nadie gasta más del 40 % de los estudios del mes), para que uno solo no deje sin estudios a los demás. |
| D3 | ¿Quién puede subir «Para el equipo»? | **Cualquier miembro**, con la declaración de derechos; el titular puede quitar libros del equipo. |
| D4 | Cuando alguien sale del equipo, ¿qué pasa con los libros que subió para el equipo? | **Se quedan en el equipo** (los subió para el equipo y el equipo pagó el procesamiento). Sus libros «Solo para mí» se van con él. |
| D5 | ¿El trabajo de cada miembro (sermones, estudios) es privado? | **Sí, en la versión 1.** Compartir trabajo, en la versión 2. |
| D6 | Un miembro que ya paga su propio plan: ¿qué pasa al unirse? | Al aceptar, **se le ofrece cancelar su plan personal**; mientras esté en el equipo usa el plan Equipo. No se cancela nada solo. |
| D7 | ¿La prueba de 30 días incluye invitar al equipo? | **Sí, con hasta 2 invitados** durante la prueba, para que una iglesia lo pruebe de verdad sin regalar el plan completo. |
| D8 | Roles en la versión 1 | **Titular y miembro.** |
| D9 | ¿Se construye ya o se valida antes? | **Validar antes:** conversar con 1 o 2 iglesias de la red, con las preguntas de D1 a D7, y empezar la fase 1 con su respuesta. La fase 0 (seguridad) va ya, sin esperar. |

## 7. Estado

1. **Fase 0, `retrieveChunks`:** PR #862 (2026-12-04).
2. **Fase 0, regla de `__system__`:** siguiente. Separar las consultas del navegador que hoy piden «lo mío O lo de la plataforma» para pedir cada libro con su dueño real, y en la regla exigir `publiclyCitable == true` para lo de la plataforma; probado en el emulador.
3. **Fase 1:** espera la validación (§8).

## 8. Validación con iglesias (D9)

**Con quién.** Una o dos iglesias o equipos de la red del fundador donde más de una persona prepare predicaciones o clases (pastor y copastor, o pastor y maestros de escuela dominical). Mejor si una ya usó Preach en la prueba.

**Cómo.** Una conversación de 20 a 30 minutos con quien decide (el pastor) y, si se puede, con uno de los que prepararían clases. Mostrar la biblioteca y el Analizador funcionando, y después preguntar. No vender: escuchar.

**Preguntas (en este orden):**

1. Hoy, ¿quiénes preparan predicaciones, estudios o clases en su iglesia? ¿Cuántas personas?
2. ¿Dónde están sus libros y comentarios? ¿Son de la iglesia o de cada uno? ¿En papel, en PDF, en Logos u otro programa?
3. Si tuvieran una biblioteca común en Preach, ¿qué subirían primero? ¿Quién la ordenaría?
4. Lo que cada uno prepara (sermones, estudios), ¿lo quieren ver entre ustedes, o cada uno guarda lo suyo? (D5)
5. ¿Cuántas personas usarían Preach en el equipo? ¿Les alcanza con 5? (D1)
6. ¿Quién pagaría: la iglesia o cada uno? ¿US$44,99 al mes por el equipo les parece razonable, caro o barato? ¿Prefieren pago anual?
7. Si alguien deja el equipo, ¿qué esperan que pase con lo que subió? (D4)
8. ¿Qué les haría decir «esto no nos sirve»?

**Qué anotar.** Las respuestas textuales a 2, 4, 5 y 6; si la idea de la biblioteca común entusiasmó o no; y si alguien se ofreció a probarlo. Con eso confirmamos D1–D8 o los ajustamos, y empezamos la fase 1.

**Señal para avanzar.** Al menos una iglesia que diga que lo usaría y pagaría como equipo, o que pida probarlo. Si ninguna lo pide, conviene postergar la fase 1 y seguir creciendo el plan individual.
