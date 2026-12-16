# Ficha de tienda — Dos Filos Preach (tablet)

Material para App Store Connect y Google Play Console (B8 de la fase «Púlpito premium»).

**Estado (2026-12-16):** la versión 1.0.0 de iOS, con la build 9, está **enviada a revisión** con lanzamiento manual: tras la aprobación, se publica a mano. Lo que está en App Store Connect manda; esta ficha copia lo publicado.

La v1 es **sólo tablet** (decisión D1): iPad en App Store y tablets en Play. Los textos no exponen «IA» (regla de copy del proyecto) ni hablan de precios. La app no vende nada dentro de ella, y la ficha no puede llevar a comprar.

---

## 1. Textos

### Español (principal)

- **Nombre (30):** Dos Filos Preach
- **Subtítulo (App Store, 30):** Herramientas para el púlpito
- **Descripción corta (Play, 80):** Tu sermón en el atril: páginas que no cortan la idea, reloj y Biblia a mano.
- **Texto promocional (App Store, 170):** Predica desde el iPad con tu sermón a la vista: letra grande, reloj por movimiento, la Biblia a un toque y notas con Apple Pencil. Funciona sin conexión.
- **Descripción (la publicada en App Store Connect, es-MX):**

> Dos Filos Preach es el atril digital del pastor. Lleva al púlpito el sermón que preparaste en Dos Filos, en una lectura pensada para mirar a la congregación y volver al texto sin perderte.
>
> EN EL PÚLPITO
> • Letra de lectura grande, tres tipografías y cinco modos de luz: claro, sepia, oscuro, atril de alto contraste y tinta electrónica.
> • Páginas que no se mueven, o un documento continuo que se desliza: tú eliges.
> • Foco de lectura: el párrafo en curso a pleno y el resto atenuado.
> • Reloj por movimiento: sabes si vas a tiempo antes de que sea tarde, con avisos que se sienten en la mano y nadie oye.
> • Bosquejo en un toque: del manuscrito completo a los puntos clave, sin perder tu lugar.
> • Pantalla negra para la oración o el llamado, con el reloj corriendo.
>
> TU SERMÓN, CON TUS MARCAS
> • Resalta, subraya y agrega marcas de predicador: pausa, énfasis, mirar a la congregación.
> • Escribe a mano con el Apple Pencil sobre el sermón; cada nota queda junto a su texto.
> • Tus marcas se guardan y se sincronizan.
>
> LA BIBLIA, SIN SALIR DEL SERMÓN
> • Toca una referencia y lee el pasaje en el momento.
> • Página de lectura pública con el pasaje del sermón, antes del primer punto.
> • Biblia integrada con búsqueda, lectura en paralelo y notas a mano.
>
> LISTO PARA EL DOMINGO
> • En el inicio, el sermón que te toca según tu plan de predicación.
> • Guarda el sermón sin conexión: predica aunque falle el internet de la iglesia.
> • La pantalla no se apaga mientras predicas.
>
> Dos Filos Preach acompaña a Dos Filos, la plataforma donde preparas tus estudios y sermones. Necesitas una cuenta de Dos Filos para ingresar. Diseñada para iPad.
>

- **Palabras clave (App Store, 100):** sermón,predicar,pastor,púlpito,predicación,Biblia,iglesia,homilética,bosquejo,teleprompter,notas
- **URL de soporte:** https://app.preach.dosfilos.com/support (correo soporte@dosfilos.com)
- **URL de marketing:** https://preach.dosfilos.com
- **URL de la política de privacidad:** https://app.preach.dosfilos.com/privacy
- **URL de borrado de cuenta (Play, «Data safety»):** https://app.preach.dosfilos.com/delete-account
- **Categoría:** Referencia (App Store: *Reference*). **Precio:** gratis. **Copyright:** 2026 PULXOS LLC.

### English

- **Name:** Dos Filos Preach
- **Subtitle:** Tools for the pulpit (no cargado: la ficha publicada sólo está en es-MX)
- **Short description (Play):** Your sermon on the pulpit: pages that never cut an idea, a clock and the Bible.
- **Promotional text:** Prepare your sermons in Dos Filos and preach them from your tablet: offline, with your clock, your marks and the Bible beside you.
- **Description:** translation of the Spanish one, same structure, no AI mentions, no prices.
- **Keywords:** sermon,preach,pastor,pulpit,church,bible,preaching,homiletics,lectern,worship

---

### La Biblia de la app (2026-12-15)

La RVR1960 tiene derechos (© Sociedades Bíblicas Unidas, 1988) y la app traía la Biblia entera adentro. Apple puede pedir prueba de la licencia (regla 5.2.1). Decisión del fundador: la tablet lleva la **Reina-Valera 1909**, de dominio público, hasta tener la licencia de la 1960. La carta para pedirla está en `CARTA_LICENCIA_RVR1960.md`.

- La 1909 tiene la ortografía de su época: «fué», «á su Hijo», «crió». Es así, no es un error.
- La numeración es la de la RVR1960, la misma que usan los sermones (ver `scripts/generate-rv1909-json.js`).
- Los títulos de los salmos van dentro del versículo 1 («Salmo de David. Jehová es mi pastor…»), como en la fuente. La RVR1960 de la app no los traía.
- Las marcas parciales hechas antes sobre la RVR1960 se muestran sobre el versículo entero: las palabras ya no coinciden. La tinta sigue en su versículo, pero puede quedar corrida porque el texto cambió.
- La web sigue con la RVR1960. No pasa por la revisión de Apple, pero el riesgo de derechos es el mismo: el aviso completo («Utilizado con permiso») va sólo en el sermón del pastor; lo que la plataforma muestra por su cuenta lleva la línea de derechos SIN «Utilizado con permiso» hasta que llegue la licencia (#901 y el PR siguiente; pedido en `CARTA_LICENCIA_RVR1960.md`).
- Si llega la licencia: volver a poner `rvr1960.json` en `packages/mobile/assets/bible/` y la versión `RVR1960` en `BibleVersionFactory`. Hace falta una build nueva.

## 2. Categoría y clasificación

- **Categoría:** Libros / Referencia (App Store: *Reference*; Play: *Books & Reference*). Alternativa: Productividad.
- **Clasificación de contenido:** sin violencia, sexo, apuestas, contenido generado por otros usuarios visible para terceros, ni compras. App Store 4+; IARC «Todos».

---

## 3. Privacidad (App Store) y seguridad de datos (Play)

Sale del código; ver `docs/app-mobile/FASE_PULPITO_PREMIUM_2026-10.md` §3.

| Dato | Para qué | Vinculado a la persona | Rastreo |
|---|---|---|---|
| Correo y nombre (cuenta, Google/Apple) | Funcionamiento de la app | Sí | No |
| ID de usuario | Funcionamiento de la app | Sí | No |
| Contenido del usuario: sermones, marcas, tinta, registro de predicación (puede incluir un lugar escrito a mano) | Funcionamiento de la app | Sí | No |
| Registros de fallos (Crashlytics): pila y mensaje del error | Diagnóstico | No: la app no le da el uid ni el correo, pero el mensaje de un error podría contener datos del contenido | No |
| Identificador de instalación (Crashlytics) | Diagnóstico | No | No (pregunta abierta: no se declaró aparte como «ID del dispositivo»; revisar si Apple lo pide) |
| Datos de rendimiento | No se recogen | — | — |
| Ubicación, contactos, fotos, micrófono | No se recogen | — | — |

- **Cifrado en tránsito:** sí (HTTPS / Firebase).
- **Borrado:** sí. Desde la app (Perfil → «Eliminar mi cuenta») y desde la URL de borrado.
- **Rastreo / ATT:** no hay. La app no usa IDFA ni publicidad.

**Publicado en App Store Connect (2026-12-16):** 5 tipos, todos con uso «Funcionalidad de la app» y sin rastreo.
- Vinculados a la persona: Nombre, Dirección de correo electrónico, ID de usuario, Otro contenido del usuario.
- No vinculado: Datos de errores (Crashlytics).
- NO se declara «Interacción con el producto»: la app no tiene analítica. Si un día se agrega, hay que declararla antes de publicar esa versión.

---

## 4. Acceso para la revisión

Los revisores no pueden crear una cuenta en la app (el registro se hace en la web y cobra).

**Cuenta demo (creada 2026-12-15):** Pro de cortesía con cuota 0, con una copia de la «Serie expositiva — Jonás» (5 sermones publicados y el plan corrido). El usuario y la contraseña están sólo en App Store Connect → Información para la revisión de la app: este repositorio es público.

**Contacto para la revisión:** Ricardo Cerda, soporte@dosfilos.com.

**Notas para el revisor (publicadas, en inglés):**

> Dos Filos Preach is the iPad companion of Dos Filos (app.preach.dosfilos.com), a platform where pastors prepare their sermons. Sermons are written on the web; this app is used to preach them. Accounts are created on the web, so please use the demo account above. Its sermons are in Spanish.
>
> How to test with the demo account:
> 1. Sign in with the demo credentials. Home shows the next sermon of the preaching plan "Serie expositiva — Jonás".
> 2. Open a sermon and tap "Enter pulpit" to open the pulpit reader. Tap the right or left third of the screen to move forward or back; tap the center to show or hide the controls.
> 3. The pen icon enables handwriting with Apple Pencil. The tune icon opens reading settings (light modes, typeface, continuous document).
> 4. Tap a Bible reference inside the sermon to read the passage. The Bible tab has the integrated Bible.
> 5. Offline: open a sermon and tap "Prepare for preaching" (it then shows "Ready offline"), then turn on Airplane Mode; the sermon still opens and can be preached.
>
> Bible texts bundled in the app: Reina-Valera 1909 (Spanish) and the American Standard Version (English), both in the public domain.
>
> The app has no purchases and shows no prices or links to buy. Account deletion: Profile > Delete my account.

**Cuidado con la cuenta demo:** si el revisor prueba «Eliminar mi cuenta», queda desactivada en el momento y se borra a los 7 días. Antes de cada envío, verificar que siga activa; si no, reactivarla desde el panel de administración (eso cancela el borrado) o recrearla.

---

**Mac con Apple Silicon:** una app sólo para iPad queda disponible en Mac por defecto, y App Attest no funciona ahí (todas las llamadas al servidor fallarían). **Hecho 2026-12-16:** en Precios y disponibilidad quedó desmarcada.

## 5. Capturas

Se generan con la app real en el dispositivo. No hay simulador con sesión disponible en esta máquina.

**App Store:** iPad 13" (2064 × 2752) o 12,9" (2048 × 2732), obligatorio por ser sólo tablet. Plan original, 5 capturas (se subieron 7, ver abajo):
1. El atril con un sermón real y el tablero (reloj y riel).
2. El atril en modo atril (oscuro), con una marca y una cita abierta.
3. La Biblia al costado del sermón.
4. El inicio con «Próximo a predicar» y el plan.
5. El informe de tiempos al salir del púlpito.

**Subidas a App Store Connect (2026-12-16):** 7 capturas de 2048 × 2732 (juego iPad 12,9"), sacadas con la build 9, en este orden: atril con tinta «Énfasis», atril con el tablero, la Biblia (RV1909) al costado, el inicio, el plan de la serie, el informe de tiempos y el detalle del sermón.

**Play:** tablet de 10" (mínimo 1080 px en el lado corto), las mismas 7, más la imagen destacada de 1024 × 500.

---

## 6. Envío

- **App Store Connect:** app `com.dosfilos.preach` (Team `9UHZPU2WCK`, `ascAppId` 6819389239 en `eas.json`). Versión 1.0.0 con la build 9 enviada a revisión el 2026-12-16.
  - **Disponible en 174 territorios: China continental FUERA.** Ofrecerla allí bloquea el envío: Apple pide una evaluación de seguridad y una declaración de contenido generado por IA (AIGC). Volver a incluirla exige esos dos trámites.
  - **Derechos de contenido:** «usa contenido de terceros»: las Biblias de la app (RV1909 y ASV, dominio público), las citas de la biblioteca del pastor y las citas de la RVR1960 dentro de sus sermones. Estas últimas entran en la regla de los 500 versículos de la Sociedad Bíblica y por eso el pie del atril dice «Utilizado con permiso». Si Apple pide la licencia (regla 5.2.1), responder con esa regla y el pedido en curso (`CARTA_LICENCIA_RVR1960.md`).
  - **Clasificación:** 4+. Las preguntas nuevas (ubicación compartida, citas) no bloquearon el envío; responderlas antes del 2027-01-15.
  - **Si rechazan la app:** revisar que la cuenta demo siga activa (si el revisor la borró, reactivarla desde el panel de administración).
- **Play Console:**
  - Crear la app.
  - Hacer la primera subida a mano (AAB de `eas build -p android --profile production`).
  - Dejar la cuenta de servicio en `packages/mobile/play-service-account.json` (gitignoreada).
- **Prueba cerrada (supuesto):** si la cuenta de Play es personal y se creó después de noviembre de 2023, Play exige una prueba cerrada con 12 testers durante 14 días antes de pasar a producción.
