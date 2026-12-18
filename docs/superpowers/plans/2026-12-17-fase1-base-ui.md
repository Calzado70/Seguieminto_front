# Fase 1 – Base común, menú por rol, 404/403 – Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dejar la base sobre la que se migran todas las vistas: permisos por ruta en un solo lugar, 403 real por rol, 404 correcto, componentes CSS comunes y menú compartido por rol.

**Architecture:** Express + EJS + CSS plano, sin frameworks nuevos. Un módulo `src/config/permisos.js` es la única fuente de rutas, roles, inicio por rol y menú; lo usan el middleware (403/404) y el partial del menú. Los estilos nuevos van con prefijo `ui-` para no chocar con las 29 hojas existentes hasta migrar cada vista.

**Tech Stack:** Node ESM, Express 4, EJS 3, `node:test` + `fetch` nativo (sin dependencias nuevas).

**Spec:** `docs/superpowers/specs/2026-12-17-modernizacion-ui-design.md`

## Global Constraints

- Sin commits ni pushes (preferencia de la usuaria): los pasos "Commit" del formato se reemplazan por "Verificar".
- No tocar producción (192.168.1.13).
- No cambiar ids, nombres de campos ni scripts de negocio de vistas existentes.
- `src/middleware/auth.js` y `src/server.js`: cambios mínimos y solo los de este plan (autorizado por la usuaria).
- Contraste mínimo WCAG AA: 4.5:1 texto normal, 3:1 texto grande y bordes de controles.
- Área táctil mínima de botones y enlaces del menú: 44×44 px.
- Breakpoints: 480, 768, 1024 px (los de `tokens.css`).

## Review Focus

1. Usuario con sesión válida pero backend degradado (429/5xx, `usuario: null`): debe pasar como hoy, nunca 403 (la API sigue protegiendo).
2. Ruta inexistente sin sesión: debe dar 404, no redirigir al login.
3. Ruta protegida existente sin sesión: debe seguir redirigiendo a `/login` (no 404).
4. Rutas públicas de captura (`/inventario-produccion`, `/inicial`, `/materia`, `/plano`, `/packing`, `/entrega`): siguen sin pedir sesión.
5. Rol desconocido o vacío en el token: solo puede abrir rutas de "cualquier autenticado"; las de admin dan 403.

---

## Mapa de permisos (decisión, basada en el backend)

Solo-administrador = páginas cuyas APIs exigen `verifyAdministrador` en el backend:
`/usuario`, `/modificar`, `/modi_bodegas`, `/crear_bodega`, `/caracteristicas`, `/ajustar-inventario`, `/validador-zonas`, `/admin-validador`.

Cualquier usuario autenticado (como hoy): `/producto`, `/supervisor`, `/historial`, `/seguimiento`, `/logistica`, `/consumo-terminada-completo`, `/inventario_supervisor`, `/catalogo`, `/importar`, `/productos`, `/inventario`, `/sesion`, `/alerta`.

Inicio por rol (igual que `public/js/login.js`): ADMINISTRADOR `/usuario`, OPERARIO `/sesion`, SUPERVISOR `/sesion`, LOGISTICA `/logistica`, otro `/`.

Menú por rol (grupos → enlaces):
- ADMINISTRADOR: Usuarios (`/usuario`), Bodegas (`/crear_bodega`, `/seguimiento`, `/ajustar-inventario`), Historial (`/historial`, `/logistica`, `/consumo-terminada-completo`), Productos (`/productos`, `/caracteristicas`, `/catalogo`), Inventarios (`/importar`, `/validador-zonas`, `/admin-validador`, `/inventario-produccion`, `/materia`).
- OPERARIO y SUPERVISOR: `/sesion`, `/supervisor`, `/inventario_supervisor`.
- LOGISTICA: `/logistica`, `/inventario_supervisor`.

---

### Task 1: Módulo de permisos y pruebas del front

**Files:**
- Create: `src/config/permisos.js`
- Create: `tests/permisos.test.js`
- Modify: `package.json` (script `"test": "node --test --test-concurrency=1 tests/"`)

**Interfaces:**
- Produces:
  - `RUTAS_PUBLICAS: Set<string>` = `/`, `/login`
  - `RUTAS_ADMIN: Set<string>` (lista del mapa)
  - `RUTAS_AUTENTICADAS: Set<string>` (lista del mapa)
  - `esRutaProtegida(path: string): boolean` → está en RUTAS_ADMIN o RUTAS_AUTENTICADAS
  - `rolPuede(path: string, rol: string|undefined): boolean`
  - `inicioDeRol(rol: string|undefined): string`
  - `menuDeRol(rol: string|undefined): Array<{ grupo: string, enlaces: Array<{ texto: string, ruta: string }> }>`
  - Ninguna ruta del menú de un rol puede ser una ruta que `rolPuede` le niegue.

- [ ] **Step 1: Write the failing tests** (`tests/permisos.test.js`)
  - `rolPuede("/usuario","OPERARIO") === false`; `rolPuede("/usuario","ADMINISTRADOR") === true`
  - `rolPuede("/sesion","OPERARIO") === true`; `rolPuede("/logistica","LOGISTICA") === true`
  - `rolPuede("/validador-zonas", undefined) === false`; `rolPuede("/catalogo", "") === true`
  - `esRutaProtegida("/no-existe") === false`; `esRutaProtegida("/alerta") === true`
  - `inicioDeRol("LOGISTICA") === "/logistica"`; `inicioDeRol("X") === "/"`
  - Para cada rol de `["ADMINISTRADOR","OPERARIO","SUPERVISOR","LOGISTICA"]`: todo enlace de `menuDeRol(rol)` cumple `rolPuede(ruta, rol)` o es ruta pública de captura (`/inventario-produccion`, `/materia`).
- [ ] **Step 2:** `npm test` → FAIL (módulo no existe).
- [ ] **Step 3:** Implementar `src/config/permisos.js` con el mapa de arriba.
- [ ] **Step 4:** `npm test` → PASS.

### Task 2: 403 por rol, 404 real y ruta `/alerta`

**Files:**
- Modify: `src/middleware/auth.js` (usar `permisos.js`; exponer `res.locals.usuario`, `res.locals.menu`, `res.locals.inicio`)
- Modify: `src/server.js` (render 404 con `res.locals` disponibles; sin otros cambios)
- Modify: `src/routes/ruta.home.js`, `src/controllers/home.controller.js` (agregar `GET /alerta` → `views.alerta.ejs`)
- Create: `src/views/views.error.403.ejs` (contenido definitivo en Task 4; aquí basta un esqueleto que renderice)
- Create: `tests/rutas.test.js`

**Interfaces:**
- Consumes: Task 1.
- Produces: en vistas protegidas, `usuario` (`{ nombre, rol, ... } | null`), `menu` (salida de `menuDeRol`), `inicio` (string).

Reglas del middleware `requiereAutenticacion`, en este orden:
1. Ruta pública → `next()`.
2. Ruta que no es `esRutaProtegida` → `next()` (cae al 404).
3. Sin token → `redirect("/login")` (como hoy).
4. Token inválido → limpiar cookie y `redirect("/login")` (como hoy).
5. `entrada.degradado` → `next()` sin chequear rol (como hoy).
6. `!rolPuede(path, usuario.rol)` → `res.status(403).render("views.error.403.ejs")`.
7. `next()`.

- [ ] **Step 1: Write the failing tests** (`tests/rutas.test.js`): levanta un backend falso con `http.createServer` en un puerto libre que responde `/user/verificar` según el header `Authorization` (`Bearer admin` → 200 rol ADMINISTRADOR; `Bearer oper` → 200 rol OPERARIO; `Bearer caido` → 503; otro → 401). Fija `process.env.BACKEND_URL` antes de importar `src/server.js` y escucha la app en un puerto libre; peticiones con `redirect: "manual"` y cookie `token=...`.
  - `GET /no-existe` sin cookie → 404 y el HTML contiene "Página no encontrada"
  - `GET /usuario` sin cookie → 302 a `/login`
  - `GET /usuario` con `oper` → 403 y contiene "Acceso denegado"
  - `GET /usuario` con `admin` → 200
  - `GET /sesion` con `oper` → 200
  - `GET /usuario` con `caido` → 200 (degradado no bloquea)
  - `GET /alerta` con `admin` → 200
  - `GET /materia` sin cookie → 200 (captura pública)
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar las reglas en `auth.js`, la ruta `/alerta` y el esqueleto 403.
- [ ] **Step 4:** `npm test` → PASS.

### Task 3: Hoja de componentes `ui.css` y carga de `tokens.css`

**Files:**
- Create: `src/public/css/ui.css`
- Modify: `src/views/partials/head.ejs` (cargar `/css/tokens.css` antes de `app.unified.css` y `/css/ui.css` después; opción `ui: false` para omitir `ui.css`)

Componentes (todos con prefijo `ui-`, usando variables de `tokens.css`):
`ui-btn` + `ui-btn--primario` (fondo `--brand` #13302e, texto blanco), `ui-btn--secundario` (borde `--brand`, texto `--brand`, fondo blanco), `ui-btn--peligro` (#b42318, texto blanco), `ui-btn--acento` (fondo `--secondary-color` #e0ff00, texto `--brand`); `ui-card`; `ui-tabla` (en < 768 px cada fila se muestra como tarjeta usando `data-label` de cada `td`); `ui-campo`, `ui-campo--error`, `ui-ayuda`, `ui-error` (texto #b42318); `ui-chip` con `data-e` para estados (`ok` #12572a/#d6f2de, `pendiente` #173b8f/#dbe7ff, `alerta` #6b4a00/#fff0cf, `error` #8c1420/#fde0e2); `ui-aviso`; `ui-pagina-error`. Foco visible: `outline: 3px solid #4361ee` con `outline-offset: 2px` en todo control `ui-`. Botones `min-height: 44px`.

- [ ] **Step 1:** Escribir `ui.css`.
- [ ] **Step 2: Verificar contraste:** script de una vez (`node -e`) que calcule la razón de contraste WCAG de cada par texto/fondo listado arriba; todas ≥ 4.5. Salida esperada: lista de pares con su razón y ningún "FALLA".
- [ ] **Step 3: Verificar que no se rompe nada:** abrir `/inventario-produccion`, `/materia` y la vista de login en el navegador a 1440 px antes y después; las capturas deben verse iguales (los estilos nuevos solo aplican a clases `ui-`).

### Task 4: Páginas 404 y 403

**Files:**
- Modify: `src/views/views.error.404.ejs`
- Modify: `src/views/views.error.403.ejs`

Contenido fijo:
- 404 — título "Página no encontrada", texto "La página que buscas no existe o ya no está disponible.", ilustración SVG en línea (caja de inventario abierta vacía con lupa), botones "Volver a la página anterior" (`history.back()`; si `history.length <= 1`, ir a `inicio`) e "Ir al inicio" (`inicio` si hay usuario, si no `/`).
- 403 — título "Acceso denegado", texto "Tu usuario no tiene permiso para abrir esta página. Si crees que es un error, pide acceso al administrador.", ilustración SVG (candado), mismos dos botones.
- Ambas usan `ui-pagina-error` y `ui-btn`, cargan `head` con `auth: false`, y no muestran menú.

- [ ] **Step 1:** Ampliar `tests/rutas.test.js`: el 404 contiene "Ir al inicio" y "Volver a la página anterior"; el 403 con `oper` contiene `href="/sesion"` (su inicio).
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Escribir las dos vistas.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Ver ambas en el navegador a 375, 768 y 1440 px: sin desbordes horizontales, botones de al menos 44 px de alto.

### Task 5: Menú compartido por rol (partial) y piloto

**Files:**
- Create: `src/views/partials/menu.ejs`
- Create: `src/public/css/menu.css`
- Create: `src/public/js/menu.js`
- Modify: `src/views/views.admin.validador.ejs` (piloto: reemplazar su navbar por el partial)
- Modify: `src/public/js/admin.validador.js` (quitar los listeners de los selects de navegación que ya no existen; nada más)

**Interfaces:**
- Consumes: `menu`, `usuario`, `inicio` de Task 2.
- Produces: `include('partials/menu')`, que las fases 2 y 3 usan en cada vista.

Comportamiento:
- ≥ 1024 px: barra lateral fija de 240 px con logo, grupos y enlaces; enlace actual resaltado (`aria-current="page"`).
- < 1024 px: barra superior con logo y botón "Menú" (`aria-expanded`, `aria-controls`); el menú se abre como panel; se cierra con Escape, con clic fuera y al navegar.
- Pie del menú: nombre y rol del usuario y botón "Cerrar sesión" que llama a `cerrarSesionTrost()` y va a `/login`.

- [ ] **Step 1:** Ampliar `tests/rutas.test.js`: `GET /admin-validador` con `admin` contiene `href="/materia"` y `aria-current="page"` en `/admin-validador`; `GET /sesion` con `oper` no contiene `href="/usuario"`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar partial, CSS, JS y el piloto.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** En el navegador, piloto a 375, 768 y 1440 px: el menú abre y cierra, Escape funciona, la tabla de inventarios no desborda la página, y la vista sigue funcionando (cerrar, abrir, administrar zonas con datos simulados).

### Task 6: Cierre de la fase

- [ ] `npm test` (front) → todo PASS; `npm test` en `Seguimeinto_back` → sin cambios (55 PASS).
- [ ] `npm run build` del front.
- [ ] Informe a la usuaria: qué cambió, lista de enlaces corregidos (por ahora `/alerta`), archivos a copiar a producción y el siguiente paso (fase 2).
