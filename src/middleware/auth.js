/* Gian ADSO */
/**
 * Protección de rutas del frontend (Fase 3.3)
 *
 * El JWT vive en localStorage, inaccesible para el servidor. Por eso este
 * middleware delega la verificación al backend, que es quien tiene el secreto
 * y la lógica de roles.
 *
 * Antes de renderizar una vista protegida:
 *   1. Comprueba que el navegador tenga un token (fallo rápido, sin red).
 *   2. Pide al backend que lo valide (/user/verificar).
 *   3. Solo si responde 200 deja continuar; en cualquier otro caso redirige
 *      a /login.
 *
 * Cache en memoria por token para no llamar al backend en cada navegación:
 * evita un round-trip por cada clic del menú manteniendo la validación real.
 */

const BACKEND_URL = (process.env.BACKEND_URL || "http://192.168.1.13:4000").replace(
  /\/+$/,
  ""  
);

import {
  RUTAS_PUBLICAS, esRutaProtegida, rolPuede, menuDeRol, inicioDeRol, normalizar,
} from "../config/permisos.js";
import rutaHome from "../routes/ruta.home.js";

// "¿Existe esta página?" lo responde el propio router de Express, con su misma
// forma de comparar rutas. Así una página nueva que olviden poner en
// permisos.js pide sesión igual (queda como "cualquier autenticado").
const rutaRegistrada = (path) => rutaHome.stack.some((capa) => capa.route && capa.match(path));

// Token -> { expiraEn, usuario }
const cache = new Map();
const TTL_CACHE_MS = 60 * 1000;

function limpiarCache() {
  const ahora = Date.now();

  for (const [token, entrada] of cache) {
    if (entrada.expiraEn <= ahora) cache.delete(token);
  }
}

function obtenerToken(req) {
  return req.cookies?.token || null;
}

function expirado(entrada) {
  return !entrada || entrada.expiraEn <= Date.now();
}

async function validarConBackend(token) {
  const entrada = cache.get(token);

  if (!expirado(entrada)) return entrada;

  try {
    const respuesta = await fetch(`${BACKEND_URL}/user/verificar`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });

    // 429 o error del servidor: el token puede seguir siendo válido, solo que
    // el backend no puede comprobarlo ahora. Cerrar sesión aquí secuestraba al
    // usuario (cookie borrada + redirección a /login en bucle) por algo que
    // no era culpa de sus credenciales, así que se deja pasar y se confía en
    // la validación real que hará cada endpoint protegido.
    if (respuesta.status === 429 || respuesta.status >= 500) {
      return { usuario: null, degradado: true };
    }

    if (!respuesta.ok) return null;

    const datos = await respuesta.json();

    cache.set(token, {
      usuario: datos.usuario || null,
      expiraEn: Date.now() + TTL_CACHE_MS,
    });

    return cache.get(token);
  } catch (error) {
    // Backend caído o inaccesible: no se entrega la vista protegida.
    console.error("[auth] No se pudo validar el token:", error.message);
    return null;
  }
}

export function requiereAutenticacion(req, res, next) {
  if (RUTAS_PUBLICAS.has(normalizar(req.path))) return next();
  // Una ruta que no existe sigue de largo hasta el 404, sin pasar por el login.
  if (!esRutaProtegida(req.path) && !rutaRegistrada(req.path)) return next();

  const token = obtenerToken(req);

  if (!token) {
    return res.redirect("/login");
  }

  validarConBackend(token)
    .then((entrada) => {
      if (!entrada) {
        cache.delete(token);
        res.clearCookie("token");
        return res.redirect("/login");
      }

      req.usuario = entrada.usuario;
      res.locals.usuario = entrada.usuario;
      res.locals.menu = menuDeRol(entrada.usuario?.rol);
      res.locals.inicio = inicioDeRol(entrada.usuario?.rol);
      res.locals.rutaActual = normalizar(req.path);

      // Backend sin poder verificar (429/5xx): se deja pasar como antes;
      // cada API protegida vuelve a revisar el rol.
      if (entrada.degradado) return next();

      if (!rolPuede(req.path, entrada.usuario?.rol)) {
        return res.status(403).render("views.error.403.ejs");
      }
      next();
    })
    .catch(() => res.redirect("/login"));
}

export { limpiarCache };
