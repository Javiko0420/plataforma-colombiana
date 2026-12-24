# Subidas firmadas a Cloudinary — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Solo usuarios autenticados pueden subir a Cloudinary y el servidor solo guarda URLs de imagen de la cuenta propia (fase 1 del diseño).

**Architecture:** Endpoint `POST /api/uploads/sign` que firma con `node:crypto` una lista blanca de parámetros; los 4 `CldUploadWidget` usan `signatureEndpoint`; un helper compartido valida las URLs de imagen en los 9 puntos de escritura.

**Tech Stack:** Next.js 15 App Router, next-cloudinary 6, NextAuth v4 + JWT móvil (`getAuthUser`), Upstash rate limit, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-20-cloudinary-signed-uploads-design.md`

## Global Constraints

- Preset firmado: `latinterritory_signed`. Carpetas: `avatars`, `businesses`, `events`.
- Claves firmables: `timestamp`, `upload_preset`, `folder`, `source` (`source` solo `uw`). Timestamp a ≤ 600 s de ahora.
- Env: `CLOUDINARY_API_SECRET` (servidor), `NEXT_PUBLIC_CLOUDINARY_API_KEY`, `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`. Nunca loguear secret ni firma.
- Limitador `upload`: 30 / 1 h, identificador `upload:<userId>`.
- Mensaje de rechazo de URL: `La imagen debe subirse desde la aplicación`.
- Sin dependencias nuevas; sin `any`; no tocar formatos de token ni audiencias.

## Review Focus

- El widget manda en `paramsToSign` alguna clave fuera de la lista → la subida web falla. Verificar en el navegador (Task 4) qué claves manda.
- Usuario OAuth con avatar de Google guarda su perfil sin cambiar la foto → debe aceptarse (test en Task 3).
- `imageUrl` con tipo no string (número, objeto) en la API de eventos → 400, no 500 ni guardado (test en Task 1 con `unknown`).
- URL con el host correcto pero de **otra** cuenta (`/otra-cuenta/image/upload/...`) o `http:` → rechazo (test en Task 1).
- Falta `CLOUDINARY_API_SECRET` en el entorno → 503 sin filtrar detalles (test en Task 2).

---

### Task 1: Núcleo `src/lib/cloudinary.ts`

**Files:**
- Create: `src/lib/cloudinary.ts`
- Test: `src/lib/__tests__/cloudinary.test.ts`

**Interfaces:**
- Produces:
  - `SIGNED_UPLOAD_PRESET = 'latinterritory_signed'`, `UPLOAD_FOLDERS = ['avatars','businesses','events'] as const`, `type UploadFolder`.
  - `signUploadParams(params: Record<string, string | number>, secret: string): string` (SHA-1 hex).
  - `validateParamsToSign(input: unknown, nowSeconds: number): { ok: true; params: Record<string, string | number> } | { ok: false; error: string }`.
  - `isOwnCloudinaryUrl(url: unknown): boolean` (lee `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` en cada llamada).
  - `areImageUrlsAllowed(candidates: readonly unknown[], existing: readonly (string | null | undefined)[]): boolean` — cada candidato debe ser string y ser propio o estar en `existing`.
  - `IMAGE_URL_ERROR = 'La imagen debe subirse desde la aplicación'`.

- [ ] **Step 1: Tests que fallan**
  - Firma: `{ timestamp: 1315060510 }` + `abcd` → `a21ad0f63beb4de2e5575204b79ab90bffb02c10`; `{ timestamp: 1315060510, public_id: 'sample_image', eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop' }` + `abcd` → `bfd09f95f331f558cbd1320e67aa8d488770583e` (vectores oficiales; el orden de entrada no importa).
  - Lista blanca: acepta `{ timestamp: now, upload_preset: 'latinterritory_signed', folder: 'events', source: 'uw' }` y `timestamp` como string numérico; rechaza clave extra (`public_id`, `overwrite`, `eager`), preset distinto, carpeta fuera de la lista, `source` ≠ `uw`, falta de `timestamp`, timestamp a 601 s (pasado y futuro), no-objeto/array/null.
  - URL: con cloud `dflpxec6d`, acepta `https://res.cloudinary.com/dflpxec6d/image/upload/v1/avatars/a.jpg`; rechaza otra cuenta, `http:`, otro host, `https://res.cloudinary.com.evil.com/dflpxec6d/...`, no-string, y todo si el cloud name no está definido.
  - `areImageUrlsAllowed`: propia → true; ajena presente en `existing` → true; ajena nueva → false; número → false; lista vacía → true.
- [ ] **Step 2:** `npm test -- --run src/lib/__tests__/cloudinary.test.ts` → FAIL (módulo inexistente).
- [ ] **Step 3:** Implementar. Serialización: claves ordenadas, `k=v` unidas por `&`, secret concatenado, `createHash('sha1')`. Normalizar `timestamp` a número entero.
- [ ] **Step 4:** Mismo comando → PASS.

### Task 2: Endpoint `POST /api/uploads/sign`

**Files:**
- Modify: `src/lib/rate-limit.ts` (agregar `upload: createLimiter(30, '1 h', 'rl:upload')`)
- Create: `src/app/api/uploads/sign/route.ts`
- Test: `src/lib/__tests__/upload-sign-route.test.ts` (patrón de `translate-route.test.ts`: `// @vitest-environment node`, mocks hoisted de `@/lib/get-auth-user` y `@/lib/rate-limit`)

**Interfaces:**
- Consumes: Task 1 (`validateParamsToSign`, `signUploadParams`); `getAuthUser(request)`; `checkRateLimit('upload', 'upload:<id>')`, `rateLimitHeaders`.
- Produces: `POST` → `200 { signature, apiKey }` | 401 | 429 | 400 `{ error }` | 503.

- [ ] **Step 1: Tests que fallan:** 401 sin usuario (sin consumir rate limit); 429 con headers; 400 por JSON inválido y por clave no permitida; 503 si falta secret o api key (y no llama a `logger` con el secret); 200 con `signature` igual a `signUploadParams(params, secret)` y `apiKey`.
- [ ] **Step 2:** Correr → FAIL.
- [ ] **Step 3:** Implementar: orden auth → rate limit → body → lista blanca → config → firma. `runtime` por defecto (Node).
- [ ] **Step 4:** Correr → PASS.

### Task 3: Validación de URLs en los 9 puntos de escritura

**Files:**
- Modify: `src/app/api/businesses/route.ts` (POST, `images`, existentes = `[]`)
- Modify: `src/app/api/businesses/[id]/route.ts` (PUT, existentes = `business.images` ya cargado para el chequeo de dueño)
- Modify: `src/app/api/events/route.ts` (POST), `src/app/api/events/[id]/route.ts` (PUT, existentes = `[existingEvent.imageUrl]`)
- Modify: `src/app/(main)/eventos/actions.ts` (`createEvent`, `updateEvent`), `src/app/(main)/admin/eventos/actions.ts` (`adminUpdateEvent`)
- Modify: `src/app/api/users/me/route.ts` (PUT y PATCH, existentes = `[user.image]` leído antes de actualizar)
- Test: `src/lib/__tests__/image-url-validation-routes.test.ts`

**Interfaces:**
- Consumes: `areImageUrlsAllowed`, `IMAGE_URL_ERROR` (Task 1).
- Regla: `undefined` → no se valida; `null` o `''` → permitido (quitar imagen); cualquier otro valor → `areImageUrlsAllowed([v], existentes)`. APIs devuelven 400 con `IMAGE_URL_ERROR` en el formato de error de cada handler; las actions devuelven su formato de error habitual.

- [ ] **Step 1: Tests que fallan** (Prisma y auth mockeados): `PUT /api/users/me` acepta conservar un avatar de Google ya guardado, acepta uno propio nuevo, rechaza uno ajeno nuevo con 400 sin llamar `prisma.user.update`; `POST /api/events` rechaza `imageUrl` ajeno y `imageUrl: 123`; `PUT /api/businesses/[id]` acepta imágenes existentes + una propia nueva y rechaza una ajena nueva.
- [ ] **Step 2:** Correr → FAIL.
- [ ] **Step 3:** Aplicar la regla en los 9 puntos.
- [ ] **Step 4:** Correr → PASS; `npm test -- --run` completo en verde.

### Task 4: Widgets web firmados

**Files:**
- Modify: `src/app/(main)/perfil/editar/page.tsx` (`avatars`), `src/components/settings/settings-tabs.tsx` (`avatars`), `src/components/ui/image-upload.tsx` (`businesses`), `src/components/eventos/EventForm.tsx` (`events`)

**Interfaces:**
- Consumes: `SIGNED_UPLOAD_PRESET`, `UploadFolder` (Task 1) — importar solo constantes, nunca `signUploadParams` en cliente (usa `node:crypto`). Si importar el módulo en cliente arrastra `node:crypto`, separar constantes en `src/lib/cloudinary-config.ts`.

- [ ] **Step 1:** Reemplazar `uploadPreset="latinterritory_uploads"` por `signatureEndpoint="/api/uploads/sign"` + `uploadPreset={SIGNED_UPLOAD_PRESET}` + `options.folder`.
- [ ] **Step 2:** `grep -rn latinterritory_uploads src` → sin resultados.
- [ ] **Step 3:** En `localhost:3000` con Playwright (sesión de prueba), abrir el widget de un formulario, iniciar una subida y registrar el cuerpo de la petición a `/api/uploads/sign`: confirmar que sus claves están en la lista blanca. Sin credenciales locales se espera 503; con ellas, 200 y subida completa.
- [ ] **Step 4:** `tsc --noEmit --incremental false`, `eslint` sobre archivos tocados, `npm run test:auth`.
- [ ] **Step 5:** Commit único de la rama (spec + plan + código) y PR, con los pasos de configuración para el dueño.
