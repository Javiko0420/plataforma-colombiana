# Subidas firmadas a Cloudinary — diseño

Fecha: 2026-12-20 · Estado: propuesto

## Intención

Hoy cualquiera puede subir archivos a la cuenta de Cloudinary de Latin
Territory: los 4 widgets web y la app Flutter usan el preset **unsigned**
`latinterritory_uploads`, cuyo nombre es visible en el bundle y en el binario
de la app. El objetivo es que **solo usuarios autenticados y en buen estado**
puedan subir, y que el servidor **solo guarde URLs de imagen de la cuenta
propia** de Cloudinary.

## Objetivos

- Endpoint que firme subidas para sesiones web (cookie NextAuth) y para la app
  (Bearer JWT móvil), con rate limit.
- Los 4 widgets web pasan a subidas firmadas, sin cambiar su interfaz.
- El servidor rechaza URLs de imagen nuevas que no sean de la cuenta propia.

## No objetivos

- Rehacer la interfaz de subida o pasar los archivos por el servidor.
- Moderar o escanear el contenido de las imágenes.
- Borrar en Cloudinary las imágenes huérfanas o antiguas.

## Anti-objetivos (sería un fracaso aunque "funcione")

- Romper las subidas de la app móvil antes de que exista su versión nueva.
- Un firmador genérico que firme cualquier parámetro: permitiría a cualquier
  usuario autenticado sobrescribir imágenes ajenas (`public_id`,
  `overwrite`) o lanzar transformaciones caras (`eager`).
- Exponer el API secret al cliente o en logs.
- Impedir que un usuario guarde su perfil o su negocio porque ya tiene una
  imagen antigua que no es de Cloudinary (p. ej. el avatar de Google).

## Enfoques considerados

1. **El servidor firma y el archivo va directo a Cloudinary (elegido).**
   Poco código, los archivos no pasan por Vercel y se conserva el widget
   (cámara, URL, estilos). El formato lo controla el preset firmado; el tamaño
   máximo solo en el cliente y por los límites de la cuenta.
2. **El archivo pasa por el servidor.** Control total (tipo real por magic
   bytes, tamaño), pero obliga a rehacer las 4 interfaces, choca con el límite
   de 4,5 MB por petición de Vercel y consume ancho de banda y CPU. Descartado
   por costo y riesgo frente a lo que gana.

Elegido el 1, junto con el despliegue en dos fases (A) para no romper la app.

## Despliegue por fases

1. **Fase 1 (este repo).** Endpoint de firma, widgets web firmados y
   validación de URLs. El preset unsigned **sigue activo** para la app.
2. **Fase 2 (repo `latinterritory-mobile`).** `CloudinaryService` pide la
   firma al endpoint con el token del usuario y publica una versión nueva.
3. **Fase 3 (consola de Cloudinary, el dueño).** Cuando la versión nueva esté
   adoptada, se borra o desactiva el preset unsigned. Las versiones viejas de
   la app dejan de poder subir imágenes.

Entre la fase 1 y la 3 todavía se puede subir anónimamente a Cloudinary con el
preset viejo, pero esas URLs ya no se pueden adjuntar a negocios, eventos ni
perfiles de otros dominios, y el abuso queda limitado a almacenamiento.

## Diseño (fase 1)

### Configuración (la carga el dueño, no el código)

- Preset nuevo en Cloudinary, modo **Signed**, nombre `latinterritory_signed`,
  formatos permitidos `jpg, jpeg, png, webp`.
- Variables en Vercel (producción, preview y desarrollo):
  - `CLOUDINARY_API_SECRET`: solo servidor.
  - `NEXT_PUBLIC_CLOUDINARY_API_KEY`: pública por diseño (la lee el widget).
  - `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`: ya existe.
- Deben existir **antes** de mergear la fase 1; si no, las subidas web fallan.

### `src/lib/cloudinary.ts` (servidor)

- Constantes: preset firmado y carpetas permitidas (`avatars`, `businesses`,
  `events`).
- `signUploadParams(params, secret)`: serializa `clave=valor` ordenadas
  alfabéticamente y unidas con `&`, agrega el secret y hace SHA-1 en hex con
  `node:crypto`. Sin dependencia nueva. Tests con los vectores oficiales de
  Cloudinary.
- `validateParamsToSign(params, now)`: lista blanca estricta.
  - Claves permitidas: `timestamp`, `upload_preset`, `folder`, `source`.
    Cualquier otra clave → rechazo.
  - `upload_preset` debe ser exactamente el preset firmado.
  - `folder`, si viene, debe estar en la lista de carpetas.
  - `source`, si viene, solo `uw` (el widget).
  - `timestamp`: entero en segundos, hasta 10 minutos anterior a `now` y
    como máximo 30 segundos posterior.

### `POST /api/uploads/sign`

- Autenticación con `getAuthUser` existente (cookie web o JWT móvil; aplica
  `getCurrentAccount`, así que cuentas inexistentes, inactivas o baneadas no
  firman). No se amplían formatos de token ni audiencias.
- Rate limit nuevo `upload`: 30 firmas por hora por usuario, con el limitador
  existente (fail-open si Redis cae, limitación ya documentada).
- Cuerpo `{ paramsToSign }` (el formato que manda `CldUploadWidget`).
- Respuesta `200 { signature, apiKey }`. `apiKey` sirve a la app para no
  tenerla fija en el binario.
- Errores: 401 sin sesión, 429 con headers de rate limit, 400 con parámetros
  no permitidos, 503 si falta la configuración (log sin secretos).
- Nunca registra el secret ni la firma.

### Widgets web

Los 4 `CldUploadWidget` cambian `uploadPreset="latinterritory_uploads"` por
`signatureEndpoint="/api/uploads/sign"` + `uploadPreset` firmado, y fijan su
carpeta:

| Componente | Carpeta |
|---|---|
| `perfil/editar/page.tsx` | `avatars` |
| `settings/settings-tabs.tsx` | `avatars` |
| `ui/image-upload.tsx` (negocios) | `businesses` |
| `eventos/EventForm.tsx` | `events` |

### Validación de URLs de imagen en el servidor

Helper en `src/lib/cloudinary.ts`:
`isOwnCloudinaryUrl(url)`: `https:`, host `res.cloudinary.com` y ruta que
empieza por `/<cloud_name>/image/upload/`.

Regla: **toda URL nueva debe ser de la cuenta propia; las que ya estaban
guardadas en ese mismo registro se aceptan aunque no lo sean** (avatares de
Google, imágenes antiguas). Así nadie queda bloqueado al editar.

Puntos donde se aplica:

| Punto | Campo |
|---|---|
| `POST /api/businesses` | `images` |
| `PUT /api/businesses/[id]` | `images` (existentes = las del negocio) |
| `POST /api/events`, `PUT /api/events/[id]` | `imageUrl` |
| `createEvent`, `updateEvent` (`eventos/actions.ts`) | `imageUrl` |
| `adminUpdateEvent` (`admin/eventos/actions.ts`) | `imageUrl` |
| `PUT` y `PATCH /api/users/me` | `image` |

Error al usuario: 400 con un mensaje claro en español ("La imagen debe
subirse desde la aplicación"). Los flujos OAuth que guardan el avatar del
proveedor no cambian: no es entrada del usuario.

## Pruebas

- Unitarias de firma (vectores oficiales) y de la lista blanca.
- Endpoint: 401, 429, 400 por clave/preset/carpeta/timestamp, 503 sin
  configuración, 200 con firma correcta. Con mocks de sesión, cuenta y rate
  limit, sin servicios reales.
- Validación de URLs: propia, de otra cuenta, otro host, `http:`, existente no
  propia aceptada, nueva no propia rechazada.
- Suite completa, `test:auth`, `tsc` y lint de archivos tocados.
- Manual del dueño tras el deploy: subir avatar, imagen de negocio y de evento
  en producción.

## Queda a criterio de quien construya

- Nombres internos de funciones y la forma exacta de los mensajes de error.
- Si la validación de URLs vive en un helper compartido o en cada handler,
  siempre que se aplique en todos los puntos de la tabla.
