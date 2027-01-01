# ADR-048 — Iglesia Fiel puede leer los sermones publicados de un pastor, con su permiso

## Estado

`proposed`

## Fecha

2027-01-01

## Contexto

Iglesia Fiel prepara los devocionales de la semana a partir de un sermón. Para eso necesita dos cosas de Preach: la lista de sermones publicados de un pastor y el texto del que se elija. Preach no tiene equipos: un sermón solo lo lee su dueño, y debe seguir siendo así salvo que él lo permita.

Ya existe un servidor de autorización (OAuth 2.1, `packages/mcp/src/oauth/`), con consentimiento y desconexión en la web.

## Decisión

1. Se agrega el permiso `sermons:read` y **un cliente fijo**, `mcp_iglesiafiel`, con direcciones de retorno exactas escritas en el código. Solo ese cliente puede pedir ese permiso, y no puede pedir otro. No se anuncia en los metadatos.
2. Dos lecturas, `GET /catalog/v1/sermons` y `GET /catalog/v1/sermons/{id}`. El usuario sale de la credencial, nunca de la petición. Un sermón ajeno, un borrador y uno inexistente responden el mismo 404.
3. Sale lo que se predica: título, pasajes, fechas, serie y texto limpio. No salen exégesis, notas del predicador, lugares, informes de fidelidad, autoría ni el identificador interno del usuario.
4. La fecha se dice como es: predicado, programado o publicado. No se deduce una de otra.
5. Una conexión por iglesia. Un pastor que sirve en dos puede desconectar una sin cortar la otra.
6. El refresco recién usado vale otra vez durante 60 segundos, solo para este cliente. Un servidor puede perder la respuesta, y sin margen el reintento cortaba la conexión. Pasado el minuto, la regla de siempre: reusarlo corta la conexión.
7. Cada lectura queda en `corpus_audit_log`.

## Alternativas consideradas

| Alternativa | Por qué descartada |
|---|---|
| Que Preach redacte los devocionales | No conoce el calendario ni al equipo de la iglesia; obliga a revisar en dos sistemas |
| Registro dinámico, como las demás aplicaciones | Cualquiera podría registrarse como «Iglesia Fiel» y pedir sermones |
| Cliente con secreto compartido | Un secreto más que rotar en dos proyectos. PKCE, retorno exacto y rotación ya cubren el riesgo |
| El enlace público de un sermón | Es por sermón y lo lee cualquiera que lo tenga |

## Consecuencias

### Positivas

- El pastor decide, ve qué se comparte y lo corta cuando quiera.
- Un permiso mínimo, separado de la biblioteca.

### Negativas

- El texto elegido se copia fuera de Preach. Iglesia Fiel se compromete a borrarlo a los 90 días o al desconectar; Preach no puede comprobarlo.
- Leer la lista recorre el contenido de todos los publicados para calcular su huella. Con cientos de sermones es aceptable; con miles habría que guardarla.
- El margen de 60 segundos debilita un poco la detección de un refresco robado, solo para este cliente.

## Impacto

- **Código afectado**: `packages/mcp` (oauth, catalogo), página de consentimiento, Aplicaciones conectadas, `firebase.json` (`/catalog/**`)
- **Migraciones requeridas**: ninguna
- **Reversibilidad**: alta. Quitar el cliente corta todas sus conexiones

## Referencias

- Servidor de autorización: `packages/mcp/src/oauth/almacen.ts`
