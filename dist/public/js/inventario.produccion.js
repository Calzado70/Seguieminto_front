/* Gian Carlos ADSO */
// Inventario Producción: los conteos se guardan en el servidor.
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var LARGO_AUTOMATICO = 13;
  var payload = verificarTokenAlCargar();
  if (!payload) return;

  var esAdmin = payload.rol === "ADMINISTRADOR";
  // Cada usuario tiene su propia cola: no se mezclan en un equipo compartido.
  var CLAVE_COLA = "invprod_pendientes_" + payload.id_usuario;
  var CLAVE_INV = "invprod_inventario";
  var zonas = [], parejas = [], enviando = false, turno = 0;

  function cuerpo(metodo, datos) {
    return { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos) };
  }
  async function api(ruta, opciones) { return (await apiFetch("/invprod" + ruta, opciones)).body; }
  function avisar(e) { mostrarToast(e.message || e, "error"); }
  // crypto.randomUUID no existe en http://192.168.x.x; getRandomValues sí.
  function uuid() {
    var b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.from(b, function (x) { return x.toString(16).padStart(2, "0"); }).join("");
    return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-");
  }
  function leerCola() {
    try { return JSON.parse(localStorage.getItem(CLAVE_COLA)) || []; } catch (e) { return []; }
  }
  function guardarCola(cola) {
    localStorage.setItem(CLAVE_COLA, JSON.stringify(cola));
    pintarCola();
  }
  function pintarCola() {
    var n = leerCola().length;
    $("pendientes").hidden = n === 0;
    $("pendientes").textContent = n + " lectura(s) esperando conexión. No cierres sesión.";
  }

  // Cerrar sesión vacía el navegador: aquí se conservan las lecturas sin enviar.
  var cerrarOriginal = window.cerrarSesionTrost;
  window.cerrarSesionTrost = function () {
    var cola = leerCola();
    cerrarOriginal();
    if (cola.length) localStorage.setItem(CLAVE_COLA, JSON.stringify(cola));
  };
  window.addEventListener("beforeunload", function (e) {
    if (leerCola().length) e.preventDefault();
  });

  // ---------- Cola de envío ----------
  async function enviarCola() {
    if (enviando) return;
    enviando = true;
    try {
      for (var cola = leerCola(); cola.length; cola = leerCola()) {
        var item = cola[0];
        try {
          var r = await api("/zonas/" + item.zona + "/lecturas", cuerpo("POST", item.datos));
          (r.advertencias || []).forEach(function (t) { mostrarToast(item.datos.codigo + ": " + t, "warning"); });
        } catch (e) {
          // Sin red, sesión vencida, límite o fallo del servidor: se reintenta, no se pierde.
          if (!e.status || e.status === 401 || e.status === 429 || e.status >= 500) return;
          alert("No se guardó el código " + item.datos.codigo + ": " + e.message);
        }
        guardarCola(leerCola().filter(function (x) { return x.datos.uuid !== item.datos.uuid; }));
      }
    } finally {
      enviando = false;
    }
    cargarLecturas();
  }

  function escanear() {
    var codigo = $("codigoInput").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!codigo) return;
    var faltan = [["parejaSelect", "una pareja"], ["conteoSelect", "un conteo"], ["zonaSelect", "una zona"]]
      .find(function (x) { return !$(x[0]).value; });
    if (faltan) { avisar("Selecciona " + faltan[1]); return; }
    var texto = $("cantidadInput").value.trim().replace(",", ".") || "1";
    var cantidad = Number(texto);
    if (!(cantidad > 0) || !Number.isInteger(cantidad * 2)) { avisar("Cantidad inválida: usa enteros o ,5"); return; }
    var cola = leerCola();
    cola.push({ zona: $("zonaSelect").value, datos: {
      uuid: uuid(), id_pareja: Number($("parejaSelect").value),
      conteo: Number($("conteoSelect").value), codigo: codigo, cantidad: cantidad,
    } });
    guardarCola(cola);
    $("codigoInput").value = "";
    $("cantidadInput").value = "";
    $("codigoInput").focus();
    enviarCola();
  }

  // ---------- Tabla ----------
  async function cargarLecturas() {
    var mio = ++turno;
    var z = $("zonaSelect").value, c = $("conteoSelect").value, p = $("parejaSelect").value;
    var filas = [];
    if (z && c && p) {
      try { filas = await api("/zonas/" + z + "/lecturas?conteo=" + c + "&id_pareja=" + p); }
      catch (e) { if (mio === turno) avisar(e); return; }
    }
    if (mio !== turno) return; // llegó tarde: ya se cambió de zona
    $("totalProductos").textContent = filas.length;
    $("tablaProductos").innerHTML = filas.map(function (f) {
      var cod = escapeHtml(f.codigo);
      return "<tr><td>" + cod + "</td><td>" + escapeHtml(f.sku) + "</td><td>" + escapeHtml(f.referencia) +
        "</td><td>" + escapeHtml(f.talla) + "</td><td><strong>" + Number(f.cantidad) + "</strong></td><td>" +
        '<button data-editar="' + cod + '" data-cantidad="' + Number(f.cantidad) + '" aria-label="Editar ' + cod + '">✏️</button>' +
        (esAdmin ? '<button data-borrar="' + cod + '" aria-label="Eliminar ' + cod + '">🗑️</button>' : "") + "</td></tr>";
    }).join("");
  }

  function datosActuales(codigo) {
    return { uuid: uuid(), id_pareja: Number($("parejaSelect").value), conteo: Number($("conteoSelect").value), codigo: codigo };
  }

  $("tablaProductos").addEventListener("click", async function (ev) {
    var b = ev.target.closest("button");
    if (!b) return;
    var zona = $("zonaSelect").value;
    if (leerCola().length) { avisar("Espera a que se envíen las lecturas pendientes."); return; }
    try {
      if (b.dataset.editar) {
        var datos = datosActuales(b.dataset.editar);
        var n = prompt("Nueva cantidad:", b.dataset.cantidad);
        if (n === null) return;
        datos.cantidad_total = n;
        await api("/zonas/" + zona + "/lecturas", cuerpo("PUT", datos));
      } else {
        var d = datosActuales(b.dataset.borrar);
        if (!confirm("¿Eliminar el código " + d.codigo + " de este conteo?")) return;
        await api("/zonas/" + zona + "/lecturas", cuerpo("DELETE", d));
      }
    } catch (e) { avisar(e); }
    cargarLecturas();
  });

  // ---------- Listas ----------
  function opciones(select, titulo, lista) {
    var previo = select.value;
    select.innerHTML = '<option value="">' + titulo + "</option>" + lista.map(function (x) {
      return '<option value="' + x.id + '">' + escapeHtml(x.nombre) + "</option>";
    }).join("");
    if (lista.some(function (x) { return String(x.id) === previo; })) select.value = previo;
  }
  function pintarAdmin(id, tipo, lista) {
    $(id).innerHTML = lista.map(function (x) {
      var n = escapeHtml(x.nombre);
      return "<li><span>" + n + '</span><button data-tipo="' + tipo + '" data-id="' + x.id + '" data-nombre="' + n +
        '" data-accion="editar" aria-label="Editar ' + n + '">✏️</button><button data-tipo="' + tipo + '" data-id="' + x.id +
        '" data-nombre="' + n + '" data-accion="borrar" aria-label="Eliminar ' + n + '">🗑️</button></li>';
    }).join("");
  }
  function pintarEstado() {
    var z = zonas.find(function (x) { return String(x.id) === $("zonaSelect").value; });
    $("estadoZona").textContent = z ? "Estado de la zona: " + z.estado : "";
  }
  async function cargarListas() {
    var inv = $("inventarioSelect").value;
    zonas = []; parejas = [];
    if (inv) {
      var r = await Promise.all([api("/inventarios/" + inv + "/zonas"), api("/inventarios/" + inv + "/parejas")]);
      if (inv !== $("inventarioSelect").value) return;
      zonas = r[0]; parejas = r[1];
    }
    opciones($("zonaSelect"), "📦 Zona", zonas);
    opciones($("parejaSelect"), "👥 Pareja", parejas);
    pintarAdmin("listaZonas", "zonas", zonas);
    pintarAdmin("listaParejas", "parejas", parejas);
    pintarEstado();
    cargarLecturas();
  }
  async function cargarInventarios(elegir) {
    var lista = await api("/inventarios");
    opciones($("inventarioSelect"), "📋 Inventario", lista);
    var id = String(elegir || localStorage.getItem(CLAVE_INV) || "");
    if (lista.some(function (x) { return String(x.id) === id; })) $("inventarioSelect").value = id;
    await cargarListas();
  }

  // ---------- Administración ----------
  $("adminCard").addEventListener("click", async function (ev) {
    var b = ev.target.closest("button");
    if (!b) return;
    var inv = $("inventarioSelect").value;
    try {
      if (b.id === "btnInventario") {
        var nombre = prompt("Nombre del inventario:");
        if (!nombre) return;
        var nuevo = await api("/inventarios", cuerpo("POST", { nombre: nombre }));
        localStorage.setItem(CLAVE_INV, nuevo.id);
        return await cargarInventarios(nuevo.id);
      }
      if (!inv) return avisar("Selecciona un inventario.");
      if (b.dataset.crear) {
        var n = prompt("Nombre:");
        if (!n) return;
        await api("/inventarios/" + inv + "/" + b.dataset.crear, cuerpo("POST", { nombre: n }));
      } else {
        var ruta = "/inventarios/" + inv + "/" + b.dataset.tipo + "/" + b.dataset.id;
        if (b.dataset.accion === "editar") {
          var e = prompt("Nuevo nombre:", b.dataset.nombre);
          if (!e) return;
          await api(ruta, cuerpo("PUT", { nombre: e }));
        } else {
          if (!confirm("¿Eliminar " + b.dataset.nombre + "?")) return;
          await api(ruta, { method: "DELETE" });
        }
      }
      await cargarListas();
    } catch (err) { avisar(err); }
  });

  // ---------- Exportar ----------
  $("btnExportar").addEventListener("click", async function () {
    var z = $("zonaSelect"), c = $("conteoSelect").value;
    if (!z.value || !c) return avisar("Selecciona zona y conteo.");
    await enviarCola();
    if (leerCola().length) return avisar("Hay lecturas sin enviar. Revisa la conexión.");
    try {
      var r = await fetch(window.__API_BASE__ + "/invprod/zonas/" + z.value + "/exportar?conteo=" + c);
      if (!r.ok) throw new Error((await r.json()).message);
      descargarBlob(await r.blob(), "Produccion_" + z.selectedOptions[0].text.replace(/[^\p{L}\p{N}]+/gu, "_") + "_Conteo" + c + ".xlsx");
    } catch (e) { avisar(e); }
  });

  // ---------- Eventos ----------
  $("codigoInput").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); escanear(); }
  });
  $("codigoInput").addEventListener("input", function () {
    if (new RegExp("^\\d{" + LARGO_AUTOMATICO + "}$").test($("codigoInput").value.trim())) escanear();
  });
  $("inventarioSelect").addEventListener("change", function () {
    localStorage.setItem(CLAVE_INV, $("inventarioSelect").value);
    cargarListas().catch(avisar);
  });
  ["parejaSelect", "conteoSelect", "zonaSelect"].forEach(function (id) {
    $(id).addEventListener("change", function () { pintarEstado(); cargarLecturas(); });
  });
  window.addEventListener("online", enviarCola);
  setInterval(function () { if (leerCola().length) enviarCola(); }, 5000);

  $("adminCard").hidden = !esAdmin;
  $("enlaceValidador").hidden = !esAdmin;
  pintarCola();
  cargarInventarios().then(enviarCola).catch(avisar);
})();
