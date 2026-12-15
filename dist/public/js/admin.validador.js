/* Gian Carlos ADSO */
// Administrador del Validador: abrir y cerrar inventarios, y reactivar zonas validadas.
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var payload = verificarTokenAlCargar();
  if (!payload) return;
  if (payload.rol !== "ADMINISTRADOR") {
    alert("Solo el administrador puede administrar el validador.");
    window.location.href = "/inventario-produccion";
    return;
  }

  var inventarios = [], actual = null, ocupado = false;
  var ACCIONES = { CERRAR: "Cerró el inventario", ABRIR: "Abrió el inventario", REACTIVAR_ZONA: "Reactivó la zona" };

  async function api(ruta, opciones) { return (await apiFetch("/invprod/admin" + ruta, opciones)).body; }
  function enviar(metodo, cuerpo) {
    return { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo || {}) };
  }
  function avisar(e) { mostrarToast(e.message || e, "error"); }
  function fecha(f) { return f ? new Date(f).toLocaleString("es-CO") : "—"; }
  function celdas(lista) { return lista.map(function (x) { return "<td>" + x + "</td>"; }).join(""); }
  function chip(estado) { return '<span class="av-chip" data-e="' + estado + '">' + estado + "</span>"; }
  function texto(x) { return escapeHtml(x === null || x === undefined || x === "" ? "—" : String(x)); }

  async function confirmar(mensaje, titulo, boton) {
    if (typeof window.trostConfirmar === "function") {
      return window.trostConfirmar(mensaje, { titulo: titulo, textoConfirmar: boton, peligro: true });
    }
    return confirm(mensaje);
  }
  async function pedir(mensaje, titulo, boton, placeholder) {
    if (typeof window.trostPedir === "function") {
      return window.trostPedir(mensaje, { titulo: titulo, textoConfirmar: boton, placeholder: placeholder });
    }
    return prompt(mensaje, "");
  }

  // Una acción a la vez; al final siempre se relee lo que hay en el servidor.
  async function accion(fn) {
    if (ocupado) return;
    ocupado = true;
    try { await fn(); } catch (e) { avisar(e); }
    ocupado = false;
    await refrescar();
  }

  function pintarInventarios() {
    $("inventarios").innerHTML = inventarios.length ? inventarios.map(function (i) {
      var abierto = i.estado === "ABIERTO";
      return '<tr class="' + (actual === i.id ? "av-actual" : "") + '">' + celdas([
        i.id, texto(i.nombre), i.tipo === "MATERIA_PRIMA" ? "Materia Prima" : "Producción", fecha(i.fecha),
        i.validadas + " de " + i.zonas, chip(i.estado), '<div class="av-nota">' + texto(i.nota) + "</div>",
        '<div class="av-acciones">' +
          '<button type="button" class="btn ' + (abierto ? "btn-secundario" : "btn-primario") + '" data-estado="' + i.id + '">' +
            (abierto ? "Cerrar" : "Abrir") + "</button>" +
          '<button type="button" class="btn btn-fantasma" data-zonas="' + i.id + '">Administrar zonas</button>' +
        "</div>",
      ]) + "</tr>";
    }).join("") : '<tr><td colspan="8">No hay inventarios registrados.</td></tr>';
  }

  async function pintarZonas() {
    if (!actual) { $("bloqueZonas").hidden = $("bloqueHistorial").hidden = true; return; }
    var datos = await api("/inventarios/" + actual + "/zonas");
    var historial = await api("/inventarios/" + actual + "/historial");
    var cerrado = datos.inventario.estado !== "ABIERTO";
    $("nombreInventario").textContent = datos.inventario.nombre;
    $("avisoCerrado").hidden = !cerrado;
    $("zonas").innerHTML = datos.zonas.length ? datos.zonas.map(function (z) {
      var puede = z.estado === "VALIDADA" && !cerrado;
      var motivo = cerrado ? "Abre el inventario primero" : z.estado !== "VALIDADA" ? "La zona está pendiente" : "";
      return "<tr>" + celdas([
        texto(z.nombre), z.tipo === "TERMINADA" ? "Terminada" : "Normal", chip(z.estado), texto(z.detalle), z.reactivaciones,
        '<button type="button" class="btn btn-primario" data-reactivar="' + z.id + '" data-nombre="' + escapeHtml(z.nombre) + '"' +
          (puede ? "" : ' disabled title="' + motivo + '"') + ">REACTIVAR VALIDACIÓN</button>",
      ]) + "</tr>";
    }).join("") : '<tr><td colspan="6">Este inventario no tiene zonas.</td></tr>';
    $("historialCambios").innerHTML = historial.length ? historial.map(function (c) {
      return "<tr>" + celdas([fecha(c.fecha), ACCIONES[c.accion] || c.accion, texto(c.zona),
        texto(c.estado_antes), texto(c.estado_despues), '<div class="av-nota">' + texto(c.nota) + "</div>", texto(c.usuario)]) + "</tr>";
    }).join("") : '<tr><td colspan="7">Sin cambios registrados.</td></tr>';
    $("bloqueZonas").hidden = $("bloqueHistorial").hidden = false;
  }

  async function refrescar() {
    try {
      inventarios = await api("/inventarios");
      if (actual && !inventarios.some(function (i) { return i.id === actual; })) actual = null;
      pintarInventarios();
      await pintarZonas();
    } catch (e) { avisar(e); }
  }

  async function cambiarEstado(inv) {
    if (inv.estado === "ABIERTO") {
      var nota = await pedir("Escribe por qué se cierra el inventario " + inv.nombre + ". La nota queda guardada.",
        "Cerrar inventario", "Cerrar inventario", "Ej.: Se finalizaron las validaciones de todas las zonas");
      if (nota === null || nota === false) return;
      nota = String(nota).trim();
      if (nota.length < 5) { avisar("Escribe el motivo del cierre (mínimo 5 letras)."); return; }
      await api("/inventarios/" + inv.id + "/estado", enviar("PUT", { estado: "CERRADO", nota: nota }));
      mostrarToast("Inventario " + inv.nombre + " cerrado.", "success");
    } else {
      if (!(await confirmar("¿Abrir de nuevo el inventario " + inv.nombre + "? Se podrá volver a contar y validar. " +
        "La nota de cierre y el historial se conservan.", "Abrir inventario", "Abrir"))) return;
      await api("/inventarios/" + inv.id + "/estado", enviar("PUT", { estado: "ABIERTO" }));
      mostrarToast("Inventario " + inv.nombre + " abierto.", "success");
    }
  }

  async function reactivar(id, nombre) {
    if (!(await confirmar("¿Reactivar la validación de la zona " + nombre + "? Quedará en \"Pendiente de conteos\" para " +
      "cargar otra vez los conteos y comparar. Lo anterior no se borra y las demás zonas no cambian.",
      "Reactivar validación", "Reactivar"))) return;
    var nota = await pedir("Motivo de la reactivación (opcional).", "Reactivar validación", "Reactivar",
      "Ej.: Se compararon archivos equivocados");
    if (nota === null || nota === false) return;
    await apiFetch("/invprod/admin/zonas/" + id + "/reactivar", enviar("POST", { nota: String(nota).trim() }));
    mostrarToast("Zona " + nombre + " reactivada. Ya puedes cargar los conteos en el validador.", "success");
  }

  $("inventarios").addEventListener("click", function (ev) {
    var boton = ev.target.closest("button");
    if (!boton) return;
    var id = Number(boton.dataset.estado || boton.dataset.zonas);
    var inv = inventarios.find(function (i) { return i.id === id; });
    if (!inv) return;
    if (boton.dataset.zonas) { actual = id; accion(function () {}); return; }
    accion(function () { return cambiarEstado(inv); });
  });
  $("zonas").addEventListener("click", function (ev) {
    var boton = ev.target.closest("button[data-reactivar]");
    if (!boton || boton.disabled) return;
    accion(function () { return reactivar(Number(boton.dataset.reactivar), boton.dataset.nombre); });
  });
  ["adminUsuario", "bodegas", "historial", "productos", "importarNav"].forEach(function (id) {
    $(id).addEventListener("change", function () { if ($(id).value) window.location.href = $(id).value; });
  });

  refrescar();
})();
