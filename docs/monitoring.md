# Monitorización de errores y uptime

Runbook operativo de la monitorización de Platinum Showcase: Sentry Cloud
(plan **Developer** gratuito, proyecto en región **EU**) para errores de
cliente/servidor, y un monitor HTTP externo gratuito apuntando a
`GET /api/health`.

El código está preparado para funcionar **apagado** (no-op) si no existe
`NEXT_PUBLIC_SENTRY_DSN`: el build, el CI y la app siguen funcionando sin
ninguna variable de Sentry. Tampoco hay Session Replay, Tracing, Feedback ni
Logs: solo captura de errores, con la mínima recogida de datos posible.

El SDK solo se activa con `NODE_ENV=production` (los eventos de `next dev`
—logs de compilación, avisos transitorios, peticiones abortadas— ensuciaban el
proyecto). Para probar el SDK en local a propósito:
`NEXT_PUBLIC_SENTRY_FORCE_ENABLE=1`. Además se descartan los errores
`Error: aborted` (`ECONNRESET`), que son desconexiones del navegador a mitad de
petición y no fallos de la app (`src/lib/sentry-filters.ts`).

## Arquitectura

| Pieza | Archivo | Notas |
| --- | --- | --- |
| SDK cliente | `src/instrumentation-client.ts` | `Sentry.init` con `enabled: isSentryEnabled(...)` (solo producción) y `onRouterTransitionStart` |
| SDK servidor (Node.js) | `src/sentry.server.config.ts` | Se carga desde `register()` en `src/instrumentation.ts`; `beforeSend` filtra abortos de cliente |
| SDK Edge | `src/sentry.edge.config.ts` | Se carga desde `register()` cuando `NEXT_RUNTIME === 'edge'` (el proxy ya no es Edge: corre en Node.js); mismo `beforeSend` |
| Filtros | `src/lib/sentry-filters.ts` | `isClientAbortError` y `isSentryEnabled`, con tests unitarios |
| Hook de peticiones | `src/instrumentation.ts` | Conserva el polling de Telegram (`TELEGRAM_POLLING=true`) y envuelve `onRequestError` para ignorar abortos de cliente |
| Error boundaries React | `src/app/error.tsx`, `src/app/global-error.tsx` | `Sentry.captureException(error)` en `useEffect` |
| Build / source maps | `next.config.ts` | `withSentryConfig`; sin `SENTRY_AUTH_TOKEN` no sube ni inyecta source maps |
| CSP | `src/proxy.ts` | `connect-src` incluye `https://*.ingest.de.sentry.io` (ingest EU) |
| Health check | `src/app/api/health/route.ts` + `src/lib/health.ts` | `SELECT 1` con timeout de ~3 s; 200/503 y `Cache-Control: no-store` |

Privacidad: en `@sentry/nextjs` v11 el antiguo `sendDefaultPii: false` se
sustituye por `dataCollection`, que aquí desactiva `userInfo`, cookies,
cabeceras, cuerpos HTTP, query params, datos de BD, variables de stack y
contenido de IA/MCP. `tracesSampleRate` es `0`.

## 1. Crear el proyecto de Sentry (región EU)

La cuenta y el proyecto los crea el dueño (no hace falta wizard interactivo ni
escribir el DSN en el repo).

1. Crear cuenta en [sentry.io](https://sentry.io) y, al crear el proyecto,
   elegir la plataforma **Next.js** y la región **EU** (los datos quedan en
   servidores europeos; buena práctica GDPR para usuarios en España/UE).
2. En el proyecto, copiar el **DSN**. Un DSN de la región EU tiene esta forma:
   `https://<key>@o<orgId>.ingest.de.sentry.io/<projectId>`.
   La CSP del proxy ya permite `https://*.ingest.de.sentry.io`; si se
   creara por error en US (`*.ingest.sentry.io`) habría que cambiarla en
   `src/proxy.ts`.
3. Anotar el **org slug** y el **project slug** (aparecen en la URL del
   proyecto y en *Settings → General Settings*).
4. Crear un **auth token** de organización en
   *Settings → Developer Settings → Organization Auth Tokens* (o *User Auth
   Tokens* si se prefiere) con permisos de lectura de la org y de releases
   (`org:read` y `project:releases`). Solo se usa en el build para subir source
   maps y crear el release; no se expone al navegador.

Límites del plan gratuito **Developer** (consultar la web por si cambian):
1 usuario, 5.000 errores/mes, 30 días de retención. Los límites de Replays y
Spans no se consumen porque esas features están desactivadas.

## 2. Variables en Vercel

*Project → Settings → Environment Variables*:

| Variable | Entornos | Valor | Notas |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SENTRY_DSN` | Production (y Preview si se quiere) | DSN del proyecto EU | Se usa en build y runtime; sin ella todo queda no-op |
| `SENTRY_ORG` | Production (y Preview) | org slug | Solo build (source maps) |
| `SENTRY_PROJECT` | Production (y Preview) | project slug | Solo build (source maps) |
| `SENTRY_AUTH_TOKEN` | Production (y Preview) | token de organización | Marcar como **Sensitive/Secret**; solo build |

Después de añadir o cambiar variables hay que **hacer redeploy**: los cambios
de env vars en Vercel no afectan a un deployment ya construido.

En local se pueden poner las mismas variables en `.env` (no subirlo al repo).
Para probar solo errores en local basta con `NEXT_PUBLIC_SENTRY_DSN`; sin
`SENTRY_AUTH_TOKEN` el build no intenta subir source maps.

## 3. Alertas por email

En Sentry, con el proyecto abierto:

1. Activar **Spike Protection** (evita que un bucle de errores consuma la
   cuota del plan gratuito; suele venir activo por defecto).
2. Crear una **Issue Alert** en *Alerts → Create Alert → Issues*:
   - Condición: `A new issue is created` (o `issue is seen more than N times`
     si se quiere aviso solo en picos).
   - Acción: enviar email a la cuenta del dueño.
3. Opcional: una segunda alerta para *issue is seen more than 10 times in 5
   minutes* (regresión o caída en producción).
4. Comprobar que el email de la cuenta está verificado en Sentry.

No hay integración con Slack/Discord ni crons de Sentry (fuera de alcance).

## 4. Uptime externo gratuito

El endpoint público `GET /api/health`:

- Ejecuta `SELECT 1` contra Postgres (Prisma `$queryRaw`) con timeout de ~3 s.
- Responde `200` con `{ "ok": true, "timestamp": "...", "release": "..." }`
  (`release` puede faltar si no hay `VERCEL_GIT_COMMIT_SHA`) cuando la BD
  responde.
- Responde `503` con `{ "ok": false }` (sin detalles internos del error)
  cuando la BD falla o agota el timeout.
- Envía `Cache-Control: no-store`, es `force-dynamic` y no requiere auth.
- Queda fuera del matcher de CSP del proxy (está bajo `api/`).

Configurar un monitor externo gratuito (Better Stack / UptimeRobot u
equivalente) en la cuenta del dueño:

1. Crear un monitor **HTTP(s)** a `https://<dominio>/api/health`.
2. Intervalo cada **1–5 minutos**; método `GET`; código esperado `200`.
3. Alerta por **email** al dueño cuando falle el check (y aviso al recuperarse).
4. Opcional: segundo monitor sobre `https://<dominio>/` para detectar caídas
   de la web aunque la API/BD sigan respondiendo.

Un 503 de `/api/health` indica que la web está arriba pero la base de datos no
responde; revisar el proyecto en Neon y los logs de Vercel antes de tocar nada.

## 5. Verificación manual

Siempre sin valores reales en el repo:

1. **Health check**: `curl -i https://<dominio>/api/health` debe devolver
   `200` y `Cache-Control: no-store`. En local:
   `curl -i http://localhost:9002/api/health`.
2. **BD caída**: detener Postgres local (o apuntar temporalmente a una
   `DATABASE_URL` inválida) y repetir el `curl`; debe devolver `503` con
   `{"ok":false}` y sin detalles del error.
3. **Error de cliente**: con el DSN configurado en Production (o en local con
   `NEXT_PUBLIC_SENTRY_FORCE_ENABLE=1`), lanzar
   un error no capturado en un componente cliente (por ejemplo, un botón
   temporal que hace `throw new Error('Sentry client test')` y luego se
   revierte). Confirmar que aparece el issue en Sentry. Nota: los errores
   lanzados desde la consola de DevTools están sandboxed y no se envían.
   Los eventos de prueba que se cuelen en el proyecto (como el antiguo
   `verification-check`) se archivan a mano en Sentry; no hace falta tocarlos
   en código.
4. **Error de servidor**: lanzar un error en un Server Component, route
   handler o Server Action (temporalmente, y revertir). Debe aparecer en
   Sentry gracias a `onRequestError`.
5. **Source maps**: en Sentry, abrir un evento y comprobar que el stack trace
   muestra archivos y líneas legibles (no minificados). Si el build se hizo sin
   `SENTRY_AUTH_TOKEN`, el stack saldrá minificado y es esperable.
6. **CSP**: en la consola del navegador no debe haber violaciones CSP al
   provocar el error de cliente (`connect-src` permite el ingest EU).

## 6. Límites del plan y qué hacer al acercarse

El plan Developer gratuito incluye 1 usuario, 5.000 errores/mes y 30 días de
retención. Si el uso se acerca al límite o llega un aviso de cuota:

- Filtrar ruido conocido con `ignoreErrors` / `beforeSend` en los `Sentry.init`
  (navegación cancelada, errores de extensiones del navegador) sin ocultar
  errores reales, o bajar `sampleRate` si el volumen es muy alto.
- Revisar *Issues* para arreglar primero los errores más repetidos.
- Si el proyecto crece, pasar a un plan de pago (Team) o considerar otra
  herramienta; no activar Replay/Tracing mientras la cuota gratuita sea
  suficiente.

## 7. Nota ops de Upstash (del plan maestro)

El aviso de inactividad de Upstash es porque la base libre solo recibe tráfico
cuando la app en **Production** llama a `checkRateLimit` (login, registro,
votos, uploads, ajustes, imágenes…). Si no hubo tráfico real reciente (o las
pruebas se hicieron en local/preview, que no usan Upstash), el aviso es
esperable. Checklist:

- [ ] Si la base está archivada: restaurarla desde Upstash Console y comprobar
      que URL/token siguen siendo los mismos que en Vercel (si cambian,
      actualizar las vars).
- [ ] Confirmar en Vercel que `UPSTASH_REDIS_REST_URL` y
      `UPSTASH_REDIS_REST_TOKEN` están en el **scope Production**.
- [ ] **Redeploy** obligatorio: los cambios de env vars en Vercel no afectan a
      un deployment ya construido.
- [ ] Verificar en producción: un login fallido / voto / registro debe llamar
      al limitador; mirar en Upstash Console que sube el contador de comandos
      y en Vercel logs que no aparece `[rate-limit] Upstash unavailable` ni el
      error de configuración.
- [ ] Anotar este chequeo en la checklist de deploy.

Comportamiento de código ya implementado (no tocar): sin vars en
`NODE_ENV=production`, `checkRateLimit` lanza error (fail-fast); si Upstash
falla en caliente, fallback a memoria por proceso con un `console.error`
único; en local/preview sin vars, memoria por proceso.

## Pendiente del humano

- Crear cuenta/proyecto Sentry EU y pegar DSN/org/project/auth token en Vercel.
- Crear monitor externo de uptime apuntando a `/api/health` y probar la alerta.
- Validar envío real de un error de prueba (cliente y servidor) desde
  producción y confirmar source maps y ausencia de violaciones CSP.
- Ejecutar la checklist de Upstash anterior.
