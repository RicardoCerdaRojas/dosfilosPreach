# Pedido de licencia de la RVR1960 — borrador

**Para quién:** la Sociedad Bíblica Chilena (SBCh), que en Chile administra los permisos de la Reina-Valera 1960 por cuenta de las Sociedades Bíblicas Unidas.

**Qué dicen sus lineamientos** (https://www.sbch.cl/sitio/multimedia/permisos-de-uso/, leídos el 2026-12-15):

- Se pueden citar hasta 500 versículos sin permiso escrito, siempre que no formen un libro completo ni pasen del 50 % de un libro o del 25 % de la obra donde aparecen, y con el aviso de derechos.
- Para más que eso, o para uso comercial, hay que pedir permiso por el formulario de contacto. La página habla de un «formulario adjunto» que no publica: este pedido lo solicita.
- El aviso para medios electrónicos es: «Texto bíblico: Reina-Valera 1960™ © Sociedades Bíblicas en América Latina, 1960. Derechos renovados 1988, Sociedades Bíblicas Unidas. Utilizado con permiso.»

**Qué cubre la regla de los 500 versículos y qué no:**

- Las citas dentro de un sermón quedan dentro de la regla: el sermón es obra del pastor. Llevan el aviso completo al pie del sermón en la web, en el enlace público, en el PDF y en el Word, y en el atril de la tablet. Un sermón citado sólo con libros en inglés se lee en la American Standard Version y no lo lleva.
- Lo que la plataforma muestra por su cuenta es uso comercial: la Biblia completa del lector de la web, el panel de la Biblia del editor, las ventanas de versículos y de pasajes, las referencias con texto del lienzo, el taller de redacción, la vista previa del tutor de griego y la página de créditos. Eso necesita el permiso escrito. Mientras no llegue, esos lugares muestran la línea de derechos sin «Utilizado con permiso».
- La tablet trae la Reina-Valera 1909, de dominio público, para la página de Lectura y las ventanas de versículos; el pie del atril lo dice.
- Cuando llegue la licencia, basta cambiar `RVR1960_COPYRIGHT` por `RVR1960_NOTICE` en esos lugares (están en `packages/domain/src/services/aggregateRequiredAttributions.ts`).
- El púlpito de la web cierra con el aviso completo del sermón, como el detalle. Los visores chicos (la ventana de pasajes, la vista previa del pasaje al crear un sermón, el versículo del taller de redacción, las referencias con texto del lienzo y la vista previa del tutor de griego) llevan la línea sin «Utilizado con permiso» (componente `Rvr1960CopyrightLine`).

**Antes de enviar:**

- Entrar a http://www.sbch.cl/sitio/contacto/ y pegar el texto de abajo en el mensaje. Si el formulario pide un asunto o un motivo, elegir el que hable de permisos o de uso comercial.
- Completar lo que está entre corchetes.
- Usar como correo de respuesta soporte@dosfilos.com o tu correo personal, no la cuenta de la iglesia.
- Guardar una copia de lo enviado y la fecha; la respuesta va a la carpeta de la ficha de la tienda.

---

**Asunto:** Solicitud de permiso para uso comercial de la Reina-Valera 1960 en una aplicación para predicadores

Estimados hermanos de la Sociedad Bíblica Chilena:

Les escribo como fundador de Dos Filos Preach, una herramienta para pastores y predicadores. Ayuda a preparar sermones expositivos a partir del texto bíblico y a predicarlos desde una tablet.

Leímos sus lineamientos de permisos de uso. Como nuestra plataforma se ofrece por suscripción, entendemos que es un uso comercial y que debe pasar por ustedes. Les pido que nos envíen el formulario de solicitud que la página menciona, y que nos indiquen las condiciones para estos usos:

1. **Aplicación para tablet** (iPad y, más adelante, Android). Trae el texto completo dentro de la app para que el pastor pueda leer y buscar sin conexión el domingo, en iglesias sin internet. El texto no se puede copiar ni exportar fuera de la app.
2. **Plataforma web** (app.preach.dosfilos.com). Muestra pasajes y capítulos completos mientras el pastor estudia y prepara su sermón.
3. **Citas en los sermones.** El pastor cita pasajes en su manuscrito, que puede imprimir, exportar en PDF o compartir con un enlace. Entendemos que esas citas caben en la regla de los 500 versículos y hoy llevan el aviso que ustedes indican; les agradeceríamos confirmarlo.

Algunos datos para evaluar el pedido:

- **Quién lo usa:** pastores y predicadores, con una cuenta personal.
- **Modelo:** suscripción mensual a la plataforma. La Biblia no se vende aparte ni tiene un precio propio.
- **Tamaño actual:** [cantidad de usuarios] usuarios. Esperamos [cantidad] durante el primer año.
- **Atribución:** en los sermones usamos el aviso para medios electrónicos tal como aparece en su página: «Texto bíblico: Reina-Valera 1960™ © Sociedades Bíblicas en América Latina, 1960. Derechos renovados 1988, Sociedades Bíblicas Unidas. Utilizado con permiso.» En el lector y las demás vistas de la plataforma mostramos la misma línea sin «Utilizado con permiso» hasta contar con su autorización. Si prefieren otra forma, la cambiamos.
- **Mientras tanto:** la app para tablet usa la Reina-Valera 1909, de dominio público, hasta recibir su respuesta.

Quedo atento al formulario, a las condiciones y a los aranceles que correspondan. Si necesitan más información sobre la aplicación, se la envío con gusto.

Bendiciones,

[Nombre]
Fundador, Dos Filos Preach
[Correo] · [Teléfono] · [País]
