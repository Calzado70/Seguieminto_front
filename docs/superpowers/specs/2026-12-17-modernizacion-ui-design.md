# Modernización de interfaz – Control de Piso (diseño aprobado)

Fecha: 2026-12-17. Aprobado por la usuaria ("si procede"), incluida la autorización para
modificar `src/middleware/auth.js` y `src/server.js` para el 403 por rol.

## Intención
Una identidad visual única, moderna y legible en todo el front, usable en celular, tablet y
computador. El administrador tiene un panel ordenado; los usuarios operativos una pantalla
simple y rápida para la planta. Sin cambiar lógica de negocio ni quitar funciones.

## Hallazgos de partida
- 26 vistas EJS, 29 hojas CSS (~10.700 líneas). `tokens.css` existe pero no se carga: el
  partial `head.ejs` carga `app.unified.css`, que redefine colores propios.
- El menú de administrador está copiado a mano en ~13 vistas (selects de navegación).
- Roles: OPERARIO, SUPERVISOR, LOGISTICA, ADMINISTRADOR. El servidor del front solo valida
  sesión (`/user/verificar`); el rol se revisa en el navegador (alert + redirección).
- Hay al menos un enlace roto: redirección a `/alerta` sin ruta.

## Metas
1. Base común: hoja de componentes sobre `tokens.css` (botones primario/secundario/peligro,
   tablas, formularios, tarjetas, chips de estado, avisos, diálogos), contraste WCAG AA.
2. Menú compartido (partial) que se arma según el rol; escrito una sola vez.
3. Administrador: menú lateral que en celular se vuelve botón de menú; tablas que en celular
   se ven como tarjetas.
4. Operativos (OPERARIO, SUPERVISOR, LOGISTICA): pantalla sencilla, botones grandes, solo sus
   opciones.
5. Formularios: obligatorios marcados, error junto al campo, botón bloqueado mientras guarda,
   confirmación al guardar; backend revisado por formulario sin cambiar reglas.
6. 404 y 403 nuevas; 403 real por rol en el servidor del front.
7. Auditoría de enlaces con lista de lo corregido.

## No metas / anti-metas
- No cambiar ids, nombres de campos ni scripts de negocio de las vistas (romperían el JS).
- No tocar producción, no commits, no pushes.
- No quitar funciones aunque parezcan en desuso; se reportan.
- Fracaso aunque "funcione": que un rol pierda acceso a algo que hoy usa, o que una vista
  operativa deje de servir con lector de código de barras.

## Enfoque elegido
Migración por fases, vista por vista, reutilizando la arquitectura (Express + EJS + CSS
plano). Alternativas descartadas: framework CSS (Bootstrap/Tailwind) — choca con 10k líneas
existentes y obliga a reescribir marcado; reescritura total en SPA — cambia la arquitectura.

## Fases
1. Base común + menú por rol + 404/403 + 403 en servidor.
2. Vistas de administrador.
3. Vistas operativas.
4. Formularios (front y backend).
5. Auditoría de enlaces y verificación en resoluciones 375 / 768 / 1024 / 1440.

## Decisiones del constructor
- Mapa de permisos por ruta en un solo módulo compartido por servidor (403) y menú.
- Las hojas CSS viejas se mantienen mientras una vista no se migra; al migrarla se recorta.
