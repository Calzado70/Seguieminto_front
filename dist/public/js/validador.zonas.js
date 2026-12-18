/* Gian Carlos ADSO */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var payload = verificarTokenAlCargar();
  if (!payload) return;
  if (payload.rol !== "ADMINISTRADOR") {
    alert("Solo el administrador puede validar inventarios.");
    window.location.href = "/inventario-produccion";
    return;
  }
  var XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  var MOTIVOS = { CANTIDAD: "Cantidad distinta", SOLO_CONTEO_1: "Solo en Conteo 1", SOLO_CONTEO_2: "Solo en Conteo 2" };
  var turno = 0, ocupado = false, actual = null;
  var BOTONES = ["archivo1", "archivo2", "btnComparar", "btnDif", "archivoR", "btnReconteo", "btnFinal"];

  async function api(ruta, opciones) { return (await apiFetch("/invprod" + ruta, opciones)).body; }
  function avisar(e) { mostrarToast(e.message || e, "error"); }
  function zonaRuta(r) { return "/zonas/" + $("zona").value + "/" + r; }
  function opciones(select, titulo, lista) {
    select.innerHTML = '<option value="">' + titulo + "</option>" + lista.map(function (x) {
      return '<option value="' + x.id + '">' + escapeHtml(x.nombre) + "</option>";
    }).join("");
  }

  function pintarBotones() {
    var e = actual ? actual.estado : "", c = actual ? actual.cargados : {};
    var abierto = e === "Pendiente de conteos" || e === "Pendiente de validación";
    var permitido = {
      archivo1: abierto, archivo2: abierto, btnComparar: e === "Pendiente de validación",
      btnDif: e === "Con diferencias" || e === "Pendiente de reconteo",
      archivoR: e === "Pendiente de reconteo", btnReconteo: e === "Pendiente de reconteo" && c.reconteo,
      btnFinal: e === "Validado correctamente",
    };
    BOTONES.forEach(function (id) { $(id).disabled = ocupado || !permitido[id]; });
    $("inventario").disabled = $("zona").disabled = ocupado;
  }

  function pintar() {
    var v = actual;
    $("estado").textContent = v ? v.estado : "Sin zona";
    $("estado").dataset.e = v ? v.estado : "";
    $("cargado1").textContent = v && v.cargados.conteo1 ? "✔ Cargado" : "";
    $("cargado2").textContent = v && v.cargados.conteo2 ? "✔ Cargado" : "";
    $("cargadoR").textContent = v && v.cargados.reconteo ? "✔ Cargado" : "";
    var comparado = Boolean(v && v.estado !== "Pendiente de conteos" && v.estado !== "Pendiente de validación");
    var ok = Boolean(v && v.estado === "Validado correctamente");
    $("resultado").hidden = !comparado;
    $("ok").hidden = !ok;
    $("bloqueDif").hidden = !comparado || ok;
    $("traza").hidden = !v || !v.archivos.length;
    // Materia Prima: la columna SKU trae la unidad de medida.
    $("colSku").textContent = v && v.materia ? "Unidad" : "SKU";
    if (v) {
      $("rTotal").textContent = v.resumen.total;
      $("rSin").textContent = v.resumen.sinDiferencia;
      $("rCon").textContent = v.resumen.conDiferencia;
      $("avisos").innerHTML = v.advertencias.map(function (a) { return "<li>" + escapeHtml(a) + "</li>"; }).join("");
      $("dif").innerHTML = v.diferencias.map(function (p) {
        return "<tr>" + [p.codigo, p.sku, p.talla, p.c1, p.c2, p.diferencia, MOTIVOS[p.causa],
          p.reconteos.map(function (r) { return r === null ? "vacío" : r; }).join(", ") || "—",
        ].map(function (x) { return "<td>" + escapeHtml(x) + "</td>"; }).join("") + "</tr>";
      }).join("");
      $("historialArchivos").innerHTML = v.archivos.map(function (a) {
        return "<tr>" + [new Date(a.fecha).toLocaleString("es-CO"), a.tipo.replace("_", " "), a.ronda,
          a.sentido !== "CARGADO" ? "Descargado" : a.externo ? "Cargado · Inventario Inicial (sin verificación)" : "Cargado",
          a.usuario || "—",
        ].map(function (x) { return "<td>" + escapeHtml(x) + "</td>"; }).join("") + "</tr>";
      }).join("");
    }
    pintarBotones();
  }

  async function refrescar() {
    var mio = ++turno, z = $("zona").value, v = null;
    if (z) v = await api("/zonas/" + z + "/validacion");
    if (mio !== turno) return;
    actual = v;
    pintar();
  }

  // Una sola acción a la vez; al final siempre se relee el estado real.
  async function accion(fn) {
    if (ocupado) return;
    ocupado = true;
    pintarBotones();
    try { await fn(); } catch (e) { avisar(e); }
    ocupado = false;
    try { await refrescar(); } catch (e) { avisar(e); pintarBotones(); }
  }

  async function bajar(ruta, nombre) {
    var r = await fetch(window.__API_BASE__ + "/invprod" + zonaRuta(ruta));
    if (!r.ok) throw new Error((await r.json()).message);
    descargarBlob(await r.blob(), nombre + "_" + $("zona").selectedOptions[0].text.replace(/[^\p{L}\p{N}]+/gu, "_") + ".xlsx");
  }

  function cargador(id, ruta) {
    $(id).addEventListener("change", function () {
      var archivo = $(id).files[0];
      if (!archivo) return;
      var destino = ruta;
      if (id === "archivoR" && actual && actual.cargados.reconteo) {
        if (!confirm("Ya hay un reconteo cargado. Este archivo lo reemplazará por completo. ¿Continuar?")) { $(id).value = ""; return; }
        destino += "?reemplazar=1";
      }
      accion(async function () {
        try {
          var r = await api(zonaRuta(destino), { method: "POST", headers: { "Content-Type": XLSX_MIME }, body: archivo, timeout: 60000 });
          var texto = "Archivo cargado: " + r.productos + " filas.";
          // Excel de Inventario Inicial: se toman solo las filas de esta zona.
          if (r.externo) texto += " Inventario Inicial (sin verificación)" +
            (r.ignoradas ? "; " + r.ignoradas + " fila(s) de otras zonas no se tomaron." : ".");
          mostrarToast(texto, "success");
        } finally { $(id).value = ""; }
      });
    });
  }
  cargador("archivo1", "conteos/1");
  cargador("archivo2", "conteos/2");
  cargador("archivoR", "reconteo");

  $("btnComparar").addEventListener("click", function () {
    if (!confirm("Al comparar, la zona se cierra: no se podrá escanear ni cambiar los conteos. ¿Continuar?")) return;
    accion(function () { return api(zonaRuta("comparar"), { method: "POST" }); });
  });
  $("btnReconteo").addEventListener("click", function () {
    accion(function () { return api(zonaRuta("validar-reconteo"), { method: "POST" }); });
  });
  $("btnDif").addEventListener("click", function () { accion(function () { return bajar("diferencias.xlsx", "Diferencias"); }); });
  $("btnFinal").addEventListener("click", function () { accion(function () { return bajar("final.xlsx", "Inventario_OK"); }); });
  $("zona").addEventListener("change", function () { actual = null; pintar(); refrescar().catch(avisar); });
  $("inventario").addEventListener("change", async function () {
    var inv = $("inventario").value;
    opciones($("zona"), "Selecciona zona", []);
    actual = null; turno++; pintar();
    try {
      var lista = inv ? await api("/inventarios/" + inv + "/zonas") : [];
      if (inv === $("inventario").value) opciones($("zona"), "Selecciona zona", lista);
    } catch (e) { avisar(e); }
  });
  ["adminUsuario", "bodegas", "historial", "productos", "importarNav"].forEach(function (id) {
    if (!$(id)) return; // menú viejo: ya no existe en la vista migrada
    $(id).addEventListener("change", function () { if ($(id).value) window.location.href = $(id).value; });
  });

  opciones($("zona"), "Selecciona zona", []);
  pintar();
  api("/inventarios").then(function (l) {
    opciones($("inventario"), "Selecciona inventario", l.map(function (x) {
      return { id: x.id, nombre: x.nombre + (x.tipo === "MATERIA_PRIMA" ? " (Materia Prima)" : "") +
        (x.estado === "CERRADO" ? " — CERRADO" : "") };
    }));
  }).catch(avisar);
})();
