/* Gian Carlos ADSO */
// Levanta el front contra un backend falso que solo responde /user/verificar.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

const USUARIOS = {
  admin: { id_usuario: 1, nombre: "Admin", rol: "ADMINISTRADOR" },
  oper: { id_usuario: 5, nombre: "Ana", rol: "OPERARIO" },
};

let backend, front, base;
const escuchar = (srv) => new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok(srv.address().port)));

before(async () => {
  backend = http.createServer((req, res) => {
    const token = (req.headers.authorization || "").replace("Bearer ", "");
    if (token === "caido") { res.writeHead(503); return res.end(); }
    if (!USUARIOS[token]) { res.writeHead(401); return res.end(); }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: true, usuario: USUARIOS[token] }));
  });
  process.env.BACKEND_URL = `http://127.0.0.1:${await escuchar(backend)}`;
  const { default: app } = await import("../src/server.js");
  front = http.createServer(app);
  base = `http://127.0.0.1:${await escuchar(front)}`;
});
after(() => { front?.close(); backend?.close(); });

async function pedir(ruta, token) {
  const r = await fetch(base + ruta, { redirect: "manual", headers: token ? { Cookie: `token=${token}` } : {} });
  return { status: r.status, location: r.headers.get("location"), html: await r.text() };
}

test("una ruta inexistente da 404, con o sin sesión", async () => {
  const sin = await pedir("/no-existe");
  assert.equal(sin.status, 404);
  assert.match(sin.html, /Página no encontrada/);
  assert.equal((await pedir("/no-existe", "admin")).status, 404);
});

test("una ruta protegida sin sesión sigue yendo al login", async () => {
  const r = await pedir("/usuario");
  assert.equal(r.status, 302);
  assert.equal(r.location, "/login");
  assert.equal((await pedir("/usuario", "token-malo")).status, 302);
});

test("403 cuando el rol no tiene permiso", async () => {
  const r = await pedir("/usuario", "oper");
  assert.equal(r.status, 403);
  assert.match(r.html, /Acceso denegado/);
  assert.equal((await pedir("/validador-zonas", "oper")).status, 403);
});

test("cada rol abre lo suyo", async () => {
  assert.equal((await pedir("/usuario", "admin")).status, 200);
  assert.equal((await pedir("/sesion", "oper")).status, 200);
  assert.equal((await pedir("/catalogo", "oper")).status, 200);
});

test("con el backend caído no se bloquea por rol", async () => {
  assert.equal((await pedir("/usuario", "caido")).status, 200);
});

test("la campana de notificaciones ya tiene página", async () => {
  assert.equal((await pedir("/alerta", "admin")).status, 200);
  assert.equal((await pedir("/alerta", "oper")).status, 403);
});

test("las pantallas de captura siguen sin pedir sesión", async () => {
  for (const ruta of ["/materia", "/inventario-produccion", "/inicial"]) {
    assert.equal((await pedir(ruta)).status, 200, ruta);
  }
});

test("Materia Prima: solo pide inventario, pareja, conteo, zona, código y cantidad", async () => {
  const { html } = await pedir("/materia");
  const form = html.slice(html.indexOf('class="form-grid"'), html.indexOf('id="btnExportar"'));
  const campos = [...form.matchAll(/<(?:select|input)[^>]*id="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(campos, ["inventarioSelect", "parejaSelect", "conteoSelect", "zonaSelect", "codigoInput",
    "referenciaInput", "descripcionInput", "cantidadInput"]);
  // Referencia y descripción arrancan ocultas: solo se habilitan si el producto no las tiene.
  for (const id of ["referenciaInput", "descripcionInput"]) assert.match(form, new RegExp(`id="${id}"[^>]* hidden`));
  for (const t of ["Código de barras", "Referencia", "Descripción", "Talla", "UM Compra", "Cantidad", "Zona"]) {
    assert.ok(html.includes(`<th>${t}</th>`), t);
  }
  assert.match(html, /id="catalogoArchivo"/);
  for (const otra of ["/inventario-produccion", "/inicial"]) {
    const r = await pedir(otra);
    assert.doesNotMatch(r.html, /catalogoArchivo|productoLeido|referenciaInput|descripcionInput/, otra);
    assert.match(r.html, /<th>SKU<\/th>/, otra);
  }
});

test("variantes de mayúsculas o barra final no saltan el control", async () => {
  assert.equal((await pedir("/USUARIO/", "oper")).status, 403);
  assert.equal((await pedir("/Usuario")).status, 302);
});

test("toda ruta del router protegido está en el mapa de permisos", async () => {
  const { default: rutaHome } = await import("../src/routes/ruta.home.js");
  const { esRutaProtegida, RUTAS_PUBLICAS } = await import("../src/config/permisos.js");
  const { default: flash } = await import("../src/routes/flash.routes.js");
  const publicas = new Set(flash.stack.filter((c) => c.route).map((c) => c.route.path));
  for (const capa of rutaHome.stack.filter((c) => c.route)) {
    const ruta = capa.route.path;
    assert.ok(esRutaProtegida(ruta) || RUTAS_PUBLICAS.has(ruta) || publicas.has(ruta), `falta en permisos: ${ruta}`);
  }
});

test("la 404 ofrece volver y regresar al inicio", async () => {
  const r = await pedir("/no-existe");
  assert.match(r.html, /Ir al inicio/);
  assert.match(r.html, /Volver a la página anterior/);
  assert.match(r.html, /no existe o ya no está disponible/);
});

test("la 403 explica el motivo y lleva al inicio del rol", async () => {
  const r = await pedir("/usuario", "oper");
  assert.match(r.html, /no tiene permiso para abrir esta página/);
  assert.match(r.html, /href="\/sesion"/);
  assert.match(r.html, /Volver a la página anterior/);
});

test("el menú compartido muestra lo del rol y marca la página actual", async () => {
  const admin = await pedir("/admin-validador", "admin");
  assert.match(admin.html, /href="\/materia"/);
  assert.match(admin.html, /href="\/admin-validador"[^>]*aria-current="page"/);
  assert.match(admin.html, /Admin · ADMINISTRADOR|Admin<\/strong>/);
});

test("el menú de un operario no muestra páginas de administración", async () => {
  const { menuDeRol } = await import("../src/config/permisos.js");
  const ejs = (await import("ejs")).default;
  const html = await ejs.renderFile("src/views/partials/menu.ejs",
    { menu: menuDeRol("OPERARIO"), usuario: { nombre: "Ana", rol: "OPERARIO" }, inicio: "/sesion", rutaActual: "/sesion" });
  assert.doesNotMatch(html, /href="\/usuario"/);
  assert.match(html, /href="\/sesion"[^>]*aria-current="page"/);
  assert.match(html, /aria-controls="menuPrincipal"/);
  assert.doesNotMatch(html, /%>|ui-contenido/, "el menú no debe dejar texto de comentarios en la página");
});

test("una página nueva que olviden poner en permisos pide sesión igual", async () => {
  const { default: rutaHome } = await import("../src/routes/ruta.home.js");
  rutaHome.get("/zz-pagina-nueva", (req, res) => res.send("contenido privado"));
  const r = await pedir("/zz-pagina-nueva");
  assert.equal(r.status, 302);
  assert.equal(r.location, "/login");
  assert.equal((await pedir("/ZZ-pagina-nueva/", "oper")).status, 200);
});

// Fases 2 y 3: toda vista con sesión usa el menú compartido y ya no trae el menú copiado a mano.
const VISTAS_ADMIN = ["/usuario", "/modificar", "/modi_bodegas", "/crear_bodega", "/caracteristicas",
  "/ajustar-inventario", "/inventario", "/seguimiento", "/historial", "/importar", "/productos",
  "/catalogo", "/validador-zonas", "/admin-validador", "/alerta"];
const VISTAS_OPERATIVAS = ["/sesion", "/supervisor", "/inventario_supervisor", "/logistica",
  "/consumo-terminada-completo", "/producto"];
const MENU_VIEJO = /class="nav-select|class="sidebar"|class="app-navbar"|class="dropdown-select|class="top-nav"|<nav class="navbar"|<header class="navbar"/;

test("las vistas de administración usan el menú compartido", async () => {
  for (const ruta of VISTAS_ADMIN) {
    const r = await pedir(ruta, "admin");
    assert.equal(r.status, 200, ruta);
    assert.match(r.html, /id="menuPrincipal"/, `${ruta} sin menú compartido`);
    assert.match(r.html, /class="ui-contenido/, `${ruta} sin contenido principal`);
    assert.match(r.html, /\/js\/menu\.js/, `${ruta} sin menu.js`);
    assert.doesNotMatch(r.html, MENU_VIEJO, `${ruta} conserva el menú viejo`);
  }
});

test("las vistas operativas usan el menú del rol", async () => {
  for (const ruta of VISTAS_OPERATIVAS) {
    const r = await pedir(ruta, "oper");
    assert.equal(r.status, 200, ruta);
    assert.match(r.html, /id="menuPrincipal"/, `${ruta} sin menú compartido`);
    assert.match(r.html, /Mi trabajo/, `${ruta} sin el menú del operario`);
    assert.doesNotMatch(r.html, /href="\/usuario"/, `${ruta} muestra administración al operario`);
    assert.doesNotMatch(r.html, MENU_VIEJO, `${ruta} conserva el menú viejo`);
  }
});

test("los botones de trabajo que estaban en la barra se conservan", async () => {
  assert.match((await pedir("/logistica", "oper")).html, /id="verInventario"/);
  assert.match((await pedir("/consumo-terminada-completo", "oper")).html, /id="verInventario"/);
  assert.match((await pedir("/producto", "oper")).html, /id="cerrarSesion"/);
  // La campana sigue, ahora como enlace a /alerta.
  assert.match((await pedir("/usuario", "admin")).html, /class="notification-btn" href="\/alerta"/);
});

test("el menú se puede ocultar y volver a mostrar en computador", async () => {
  const { menuDeRol } = await import("../src/config/permisos.js");
  const ejs = (await import("ejs")).default;
  for (const rol of ["ADMINISTRADOR", "OPERARIO"]) {
    const html = await ejs.renderFile("src/views/partials/menu.ejs",
      { menu: menuDeRol(rol), usuario: { nombre: "X", rol }, rutaActual: "/sesion" });
    assert.match(html, /class="ui-menu-ocultar"[^>]*aria-label="Ocultar menú"/, rol);
    // La preferencia se aplica antes de pintar para que el menú no parpadee al cargar.
    assert.match(html, /ui_menu_oculto/, rol);
  }
});

// Fases 4 y 5: formularios y enlaces.
test("formularios: toda vista carga la validación común y los guardados marcan obligatorios", async () => {
  const { html } = await pedir("/usuario", "admin");
  assert.match(html, /\/js\/formularios\.js/);
  assert.match(html, /\/css\/formularios\.css/);
  const fs = await import("node:fs");
  const vistas = { "views.crear.usuario.ejs": "userForm", "views.modificar.usuarios.ejs": "userForm",
    "views.crear.bodegas.ejs": "bodegaForm", "views.modificar.bodegas.ejs": "bodegaForm",
    "views.caracteristicas.ejs": "caracteristicaForm", "views.sesion.ejs": "formSesion", "views.login.ejs": "loginForm" };
  for (const [vista, id] of Object.entries(vistas)) {
    const texto = fs.readFileSync(`src/views/${vista}`, "utf8");
    assert.match(texto, new RegExp(`id="${id}"[^>]*data-ui-form`), vista);
  }
  // Capacidad de bodega: entera, como la columna INT de la base.
  for (const v of ["views.crear.bodegas.ejs", "views.modificar.bodegas.ejs"]) {
    assert.doesNotMatch(fs.readFileSync(`src/views/${v}`, "utf8"), /step="0\.01"/, v);
  }
});

test("enlaces: la campana de alertas es un enlace real y sin número inventado", async () => {
  const fs = await import("node:fs");
  for (const v of fs.readdirSync("src/views").filter((f) => f.endsWith(".ejs"))) {
    const texto = fs.readFileSync(`src/views/${v}`, "utf8");
    assert.doesNotMatch(texto, /irAVistaAlertas|notification-badge">1</, v);
  }
  const { html } = await pedir("/modificar", "admin");
  assert.match(html, /<a class="notification-btn" href="\/alerta"/);
});

test("bodegas: eliminar se confía del estado HTTP, no de un campo success que el servidor no envía", async () => {
  const fs = await import("node:fs");
  const vm = await import("node:vm");
  const codigo = fs.readFileSync("src/public/js/crear.bodegas.js", "utf8");
  const fuente = codigo.match(/async function eliminarBodega[\s\S]*?\n\}\r?\n/)[0];
  const correr = async (apiFetch) => {
    const avisos = [];
    let recargas = 0;
    const ctx = { apiFetch, console: { error() {} }, window: { location: {} }, localStorage: { getItem: () => "t" },
      trostConfirmar: async () => true, showToast: (m, tipo) => avisos.push([m, tipo]), cargarBodegas: async () => { recargas++; } };
    vm.runInNewContext(`${fuente}; this.fn = eliminarBodega;`, ctx);
    await ctx.fn({ currentTarget: { getAttribute: () => "3" } });
    return { avisos, recargas };
  };
  const bien = await correr(async () => ({ error: false, status: 201, body: "Bodega eliminada correctamente" }));
  assert.deepEqual(bien, { avisos: [["Bodega eliminada correctamente", "success"]], recargas: 1 });
  const mal = await correr(async () => { throw new Error("No se pudo eliminar la bodega"); });
  assert.deepEqual(mal, { avisos: [["Error: No se pudo eliminar la bodega", "error"]], recargas: 0 });
});

test("Transferencias: el tipo de movimiento lo fija el sistema y la devolución nace oculta", async () => {
  const { html } = await pedir("/supervisor", "oper");
  assert.match(html, /<select class="form-control" id="tipoMovimientoSelect" disabled/);
  assert.match(html, /id="devolucion-container" hidden/);
  assert.match(html, /id="motivoDevolucion"/);
});

// Sin auth.js las peticiones salen sin token y el backend responde 401.
test("toda página del menú carga auth.js antes de sus propios scripts", async () => {
  const { RUTAS_ADMIN, RUTAS_AUTENTICADAS } = await import("../src/config/permisos.js");
  for (const ruta of [...RUTAS_ADMIN, ...RUTAS_AUTENTICADAS]) {
    const { status, html } = await pedir(ruta, "admin");
    assert.equal(status, 200, ruta);
    const auth = html.indexOf('src="/js/auth.js"');
    assert.ok(auth > html.indexOf('src="/js/api.js"') && auth > 0, `${ruta} no carga auth.js`);
  }
});
