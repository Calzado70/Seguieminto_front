/* Gian Carlos ADSO */
import test from "node:test";
import assert from "node:assert/strict";
import { rolPuede, esRutaProtegida, inicioDeRol, menuDeRol } from "../src/config/permisos.js";

const ROLES = ["ADMINISTRADOR", "OPERARIO", "SUPERVISOR", "LOGISTICA"];
const CAPTURA_PUBLICA = new Set(["/inventario-produccion", "/materia"]);

test("solo el administrador abre las páginas de administración", () => {
  assert.equal(rolPuede("/usuario", "OPERARIO"), false);
  assert.equal(rolPuede("/usuario", "ADMINISTRADOR"), true);
  assert.equal(rolPuede("/validador-zonas", undefined), false);
  assert.equal(rolPuede("/alerta", "OPERARIO"), false);
  assert.equal(rolPuede("/alerta", "ADMINISTRADOR"), true);
});

test("las demás páginas siguen abiertas a cualquier usuario con sesión", () => {
  assert.equal(rolPuede("/sesion", "OPERARIO"), true);
  assert.equal(rolPuede("/logistica", "LOGISTICA"), true);
  assert.equal(rolPuede("/catalogo", ""), true);
});

test("rutas protegidas e inexistentes", () => {
  assert.equal(esRutaProtegida("/no-existe"), false);
  assert.equal(esRutaProtegida("/alerta"), true);
  assert.equal(esRutaProtegida("/"), false);
});

test("inicio por rol igual que el login", () => {
  assert.equal(inicioDeRol("ADMINISTRADOR"), "/usuario");
  assert.equal(inicioDeRol("OPERARIO"), "/sesion");
  assert.equal(inicioDeRol("SUPERVISOR"), "/sesion");
  assert.equal(inicioDeRol("LOGISTICA"), "/logistica");
  assert.equal(inicioDeRol("X"), "/");
});

test("el menú de cada rol solo lleva a páginas que puede abrir", () => {
  for (const rol of ROLES) {
    const enlaces = menuDeRol(rol).flatMap((g) => g.enlaces);
    assert.ok(enlaces.length > 0, rol);
    for (const e of enlaces) assert.ok(rolPuede(e.ruta, rol) || CAPTURA_PUBLICA.has(e.ruta), `${rol} ${e.ruta}`);
  }
  assert.deepEqual(menuDeRol(undefined), []);
});

test("el administrador conserva todas las opciones de su menú viejo", () => {
  const rutas = menuDeRol("ADMINISTRADOR").flatMap((g) => g.enlaces.map((e) => e.ruta));
  for (const r of ["/usuario", "/crear_bodega", "/seguimiento", "/inventario", "/ajustar-inventario", "/catalogo",
    "/productos", "/caracteristicas", "/historial", "/logistica", "/consumo-terminada-completo",
    "/importar", "/validador-zonas", "/admin-validador"]) assert.ok(rutas.includes(r), r);
});

test("operario y supervisor conservan sesión, transferencias e inventario", () => {
  for (const rol of ["OPERARIO", "SUPERVISOR"]) {
    const rutas = menuDeRol(rol).flatMap((g) => g.enlaces.map((e) => e.ruta));
    for (const r of ["/sesion", "/supervisor", "/inventario_supervisor"]) assert.ok(rutas.includes(r), `${rol} ${r}`);
  }
});
