/* Gian Carlos ADSO */
// Única fuente de permisos del front: qué rol abre cada página, a dónde va
// cada rol al entrar y qué menú ve. La usan el middleware (403/404) y el
// partial del menú.
//
// Solo-administrador = páginas cuyas APIs ya exigen verifyAdministrador en
// el backend. El resto queda abierto a cualquier usuario con sesión, como
// antes, para no quitarle a nadie algo que usa hoy.

export const RUTAS_PUBLICAS = new Set(["/", "/login"]);

export const RUTAS_ADMIN = new Set([
  "/usuario", "/modificar", "/modi_bodegas", "/crear_bodega", "/caracteristicas",
  "/ajustar-inventario", "/validador-zonas", "/admin-validador",
  // Campana de notificaciones: solo se enlaza desde pantallas de administración.
  "/alerta",
]);

export const RUTAS_AUTENTICADAS = new Set([
  "/producto", "/supervisor", "/historial", "/seguimiento", "/logistica",
  "/consumo-terminada-completo", "/inventario_supervisor", "/catalogo", "/importar",
  "/productos", "/inventario", "/sesion",
]);

export const INICIOS = { ADMINISTRADOR: "/usuario", OPERARIO: "/sesion", SUPERVISOR: "/sesion", LOGISTICA: "/logistica" };

const OPERATIVO = [{
  grupo: "Mi trabajo",
  enlaces: [
    { texto: "Iniciar sesión de escaneo", ruta: "/sesion" },
    { texto: "Transferencias", ruta: "/supervisor" },
    { texto: "Consultar inventario", ruta: "/inventario_supervisor" },
  ],
}];

const MENUS = {
  ADMINISTRADOR: [
    { grupo: "Usuarios", enlaces: [{ texto: "Crear usuarios", ruta: "/usuario" }] },
    { grupo: "Bodegas", enlaces: [
      { texto: "Crear bodegas", ruta: "/crear_bodega" },
      { texto: "Seguimiento bodega", ruta: "/seguimiento" },
      { texto: "Inventario de bodegas", ruta: "/inventario" },
      { texto: "Ajuste de inventario", ruta: "/ajustar-inventario" },
    ] },
    { grupo: "Historial", enlaces: [
      { texto: "Lista de historial", ruta: "/historial" },
      { texto: "Producto en logística", ruta: "/logistica" },
      { texto: "Consumo a terminada completo", ruta: "/consumo-terminada-completo" },
    ] },
    { grupo: "Productos", enlaces: [
      { texto: "Lista de productos", ruta: "/productos" },
      { texto: "Características", ruta: "/caracteristicas" },
      { texto: "Catálogo", ruta: "/catalogo" },
    ] },
    { grupo: "Inventarios", enlaces: [
      { texto: "Carga masiva", ruta: "/importar" },
      { texto: "Validador por zonas", ruta: "/validador-zonas" },
      { texto: "Administrador del validador", ruta: "/admin-validador" },
      { texto: "Inventario producción", ruta: "/inventario-produccion" },
      { texto: "Inventario materia prima", ruta: "/materia" },
    ] },
  ],
  OPERARIO: OPERATIVO,
  SUPERVISOR: OPERATIVO,
  LOGISTICA: [{
    grupo: "Mi trabajo",
    enlaces: [
      { texto: "Logística", ruta: "/logistica" },
      { texto: "Consultar inventario", ruta: "/inventario_supervisor" },
    ],
  }],
};

// Express no distingue mayúsculas ni la barra final (/USUARIO/ abre /usuario):
// se decide siempre sobre la ruta normalizada para que nadie salte el control.
export const normalizar = (path) => String(path || "/").toLowerCase().replace(/\/+$/, "") || "/";

export const esRutaProtegida = (path) => {
  const p = normalizar(path);
  return RUTAS_ADMIN.has(p) || RUTAS_AUTENTICADAS.has(p);
};

export function rolPuede(path, rol) {
  if (RUTAS_ADMIN.has(normalizar(path))) return rol === "ADMINISTRADOR";
  return true;
}

export const inicioDeRol = (rol) => INICIOS[rol] || "/";

export const menuDeRol = (rol) => MENUS[rol] || [];
