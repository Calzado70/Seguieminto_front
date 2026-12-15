/* Gian Carlos ADSO */
// Inventario Producción: los conteos se guardan en el servidor.
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var LARGO_AUTOMATICO = 13;
  // Los dos últimos dígitos del código son la talla. El servidor valida lo mismo.
  var MENSAJE_TALLA = "El código de barras no contiene una talla válida. Solo se permiten tallas entre 33 y 48.";
  function tallaValida(codigo) {
    var t = codigo.slice(-2);
    return codigo.length > 2 && /^\d{2}$/.test(t) && Number(t) >= 33 && Number(t) <= 48;
  }
  // Se puede contar sin iniciar sesión. Con sesión de administrador se ven más opciones.
  var payload = leerPayloadToken() || {};
  if (payload.id_usuario) verificarTokenAlCargar();

  var esAdmin = payload.rol === "ADMINISTRADOR";
  // Una sola cola por equipo: se envía con o sin sesión.
  var CLAVE_COLA = "invprod_pendientes_equipo";
  var CLAVE_RECH = "invprod_rechazadas_equipo";
  // /materia usa esta pantalla para Materia Prima: unidad fija por código,
  // talla libre, cantidades con hasta 3 decimales y sin la regla de talla 33-48.
  var materia = document.body.dataset.modo === "materia";
  var TIPO = materia ? "MATERIA_PRIMA" : "PRODUCCION";
  var CLAVE_INV = materia ? "invprod_inventario_mp" : "invprod_inventario";
  var zonas = [], parejas = [], enviando = false, turno = 0, pausa = null;
  // La vista /inicial usa esta misma pantalla sin las zonas TERMINADA.
  var sinTerminadas = document.body.hasAttribute("data-sin-terminadas");
  // Zonas TERMINADA: consultas del SKU al catálogo, guardadas por SKU.
  var catalogo = {};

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
  function leerLista(clave) {
    try { return JSON.parse(localStorage.getItem(clave)) || []; } catch (e) { return []; }
  }
  function leerCola() { return leerLista(CLAVE_COLA); }
  function guardarCola(cola) {
    localStorage.setItem(CLAVE_COLA, JSON.stringify(cola));
    pintarCola();
  }
  function pintarCola() {
    var n = leerCola().length;
    $("pendientes").hidden = n === 0;
    $("pendientes").textContent = n + " lectura(s) esperando conexión. No cierres esta página.";
  }

  window.addEventListener("beforeunload", function (e) {
    if (leerCola().length) e.preventDefault();
  });

  // Lo que el servidor rechaza se queda a la vista hasta que alguien lo anote.
  function pintarRechazadas() {
    var lista = leerLista(CLAVE_RECH);
    $("rechazadas").hidden = !lista.length;
    $("listaRechazadas").innerHTML = lista.map(function (x) {
      var partes = [x.datos.codigo];
      if (x.datos.sku) partes.push("SKU " + x.datos.sku);
      if (x.datos.unidad) partes.push(x.datos.unidad);
      return "<li><span>" + escapeHtml(partes.concat(["cantidad " + x.datos.cantidad, x.textoZona, x.textoPareja,
        "Conteo " + x.datos.conteo, x.motivo]).join(" · ")) +
        '</span><button type="button" data-uuid="' + escapeHtml(x.datos.uuid) + '">Ya la anoté</button></li>';
    }).join("");
  }
  $("listaRechazadas").addEventListener("click", function (ev) {
    var id = ev.target.dataset.uuid;
    if (!id || !confirm("¿Quitar esta lectura de la lista?")) return;
    localStorage.setItem(CLAVE_RECH, JSON.stringify(leerLista(CLAVE_RECH).filter(function (x) { return x.datos.uuid !== id; })));
    pintarRechazadas();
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
          var rechazadas = leerLista(CLAVE_RECH);
          if (!rechazadas.some(function (x) { return x.datos.uuid === item.datos.uuid; })) {
            rechazadas.push(Object.assign({ motivo: e.message }, item));
            localStorage.setItem(CLAVE_RECH, JSON.stringify(rechazadas));
          }
          pintarRechazadas();
          avisar("No se guardó " + item.datos.codigo + ": " + e.message);
        }
        guardarCola(leerCola().filter(function (x) { return x.datos.uuid !== item.datos.uuid; }));
      }
    } finally {
      enviando = false;
    }
    cargarLecturas();
  }

  // ---------- Zonas TERMINADA ----------
  // Se reconocen por el tipo que guarda la base de datos, no por el nombre.
  function zonaActual() {
    return zonas.find(function (x) { return String(x.id) === $("zonaSelect").value; });
  }
  function esTerminada() {
    var z = zonaActual();
    return !!z && z.tipo === "TERMINADA";
  }
  function pintarModoZona() {
    var terminada = esTerminada();
    $("ayudaTerminada").hidden = !terminada;
    if (materia) return; // conserva su propio texto de ayuda
    $("codigoInput").placeholder = terminada ?"📸 Escanea el código (el SKU se escribe en la tabla)" : "📸 Escanea el código";
  }

  /**
   * Consulta el catálogo una vez por SKU y código. El servidor comprueba que el
   * SKU sea del producto escaneado. Devuelve { resultado } o { error }.
   */
  function consultarSku(sku, codigo) {
    var llave = sku + "|" + codigo;
    if (!catalogo[llave]) {
      catalogo[llave] = api("/catalogo/sku/" + encodeURIComponent(sku) + "?codigo=" + encodeURIComponent(codigo)).then(function (r) {
        // Un backend sin esta ruta responde 200 con otra cosa ("Bienvenido").
        if (!r || !Array.isArray(r.referencias)) {
          delete catalogo[llave];
          var e = new Error("El servidor no tiene la búsqueda de SKU. Hay que actualizar y reiniciar el backend.");
          e.status = 501;
          return { error: e };
        }
        return { resultado: r };
      }, function (e) {
        if (!e.status || e.status >= 500) delete catalogo[llave]; // sin red: se puede reintentar
        return { error: e };
      });
    }
    return catalogo[llave];
  }

  function celdaRef(input) { return input.closest("tr").querySelector(".ref-celda"); }
  function pintarRef(input, clase, texto) {
    var celda = celdaRef(input);
    celda.className = "ref-celda " + clase;
    celda.textContent = texto;
    delete celda.dataset.sku;
  }

  // Muestra la referencia mientras se escribe. No guarda nada.
  async function verReferencia(input) {
    var sku = input.value.trim().toUpperCase();
    var anterior = input.dataset.anterior;
    if (!sku || sku === anterior) {
      var tr = input.closest("tr");
      pintarRef(input, anterior ? "" : "pendiente", anterior ? tr.dataset.referencia : "Escribe el SKU");
      return null;
    }
    var r = consultarSku(sku, input.dataset.codigo);
    var celdaActual = celdaRef(input);
    if (!(celdaActual.dataset.sku === sku && celdaActual.querySelector("select"))) pintarRef(input, "pendiente", "Buscando…");
    r = await r;
    if (input.value.trim().toUpperCase() !== sku || !input.isConnected) return null; // ya cambió
    if (r.resultado) {
      var refs = r.resultado.referencias;
      if (refs.length === 1) {
        pintarRef(input, "vista", refs[0]);
      } else {
        var celda = celdaRef(input);
        if (celda.dataset.sku === sku && celda.querySelector("select")) return r; // ya está a la vista
        celda.className = "ref-celda";
        celda.dataset.sku = sku;
        celda.innerHTML = '<select class="select-ref" aria-label="Referencia"><option value="">Escoge la referencia</option>' +
          refs.map(function (x) { return '<option value="' + escapeHtml(x) + '">' + escapeHtml(x) + "</option>"; }).join("") + "</select>";
      }
    } else if (r.error.status === 404) {
      pintarRef(input, "error", "No se encontró el producto con SKU " + sku);
    } else {
      pintarRef(input, "error", r.error.status ? r.error.message : "Sin conexión");
    }
    return r;
  }

  // Guarda el SKU en el mismo registro: la cantidad se conserva.
  // Enter y "change" pueden llegar juntos: solo corre uno a la vez.
  async function guardarSku(input) {
    if (!input || input.dataset.enviando) return;
    input.dataset.enviando = "1";
    var listo = false;
    try { listo = await enviarSku(input); } finally { if (!listo) delete input.dataset.enviando; }
  }
  async function enviarSku(input) {
    var sku = input.value.trim().toUpperCase();
    var anterior = input.dataset.anterior;
    if (!sku) { input.value = anterior; verReferencia(input); return false; }
    if (sku === anterior) return false;
    if (leerCola().length) { avisar("Espera a que se envíen las lecturas pendientes."); return false; }
    var r = await verReferencia(input);
    if (!r) return false;
    if (r.error) { avisar(r.error.status === 404 ? "No se encontró el producto con SKU " + sku + "." : r.error); input.focus(); return false; }
    var datos = datosActuales(input.dataset.codigo, anterior);
    delete datos.sku;
    datos.sku_anterior = anterior;
    datos.sku = sku;
    if (r.resultado.referencias.length > 1) {
      var sel = celdaRef(input).querySelector("select");
      if (!sel || !sel.value) { if (sel) sel.focus(); return false; } // la lista ya dice "Escoge la referencia"
      datos.referencia = sel.value;
    }
    try {
      await api("/zonas/" + $("zonaSelect").value + "/lecturas/sku", cuerpo("PUT", datos));
    } catch (e) {
      avisar(e);
      input.focus();
      return false;
    }
    await cargarLecturas();
    $("codigoInput").focus();
    return true;
  }

  function escanear() {
    clearTimeout(pausa);
    var codigo = $("codigoInput").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!codigo) return;
    var faltan = [["parejaSelect", "una pareja"], ["conteoSelect", "un conteo"], ["zonaSelect", "una zona"]]
      .find(function (x) { return !$(x[0]).value; });
    if (faltan) { avisar("Selecciona " + faltan[1]); return; }
    if (materia) { escanearMateria(codigo); return; }
    if (!tallaValida(codigo)) { avisar(MENSAJE_TALLA); $("codigoInput").select(); return; }
    var texto = $("cantidadInput").value.trim().replace(",", ".") || "1";
    var cantidad = Number(texto);
    if (!(cantidad > 0) || !Number.isInteger(cantidad * 2)) { avisar("Cantidad inválida: usa enteros o ,5"); return; }
    // En TERMINADA no se envía SKU: el servidor suma al registro que ya tiene
    // ese código, o crea uno pendiente que se completa en la tabla.
    var cola = leerCola();
    cola.push({ zona: $("zonaSelect").value, textoZona: $("zonaSelect").selectedOptions[0].text,
      textoPareja: $("parejaSelect").selectedOptions[0].text, datos: {
      uuid: uuid(), id_pareja: Number($("parejaSelect").value),
      conteo: Number($("conteoSelect").value), codigo: codigo, cantidad: cantidad,
    } });
    guardarCola(cola);
    $("codigoInput").value = "";
    $("cantidadInput").value = "";
    $("codigoInput").focus();
    enviarCola();
  }

  // Materia Prima: se escanea el código y luego se escribe la cantidad.
  function escanearMateria(codigo) {
    var unidad = $("unidadSelect").value;
    if (!unidad) { avisar("Selecciona la unidad de medida"); $("unidadSelect").focus(); return; }
    var texto = $("cantidadInput").value.trim().replace(",", ".");
    if (!texto) { $("cantidadInput").focus(); return; } // falta la cantidad: se espera
    if (!/^\d+(\.\d{1,3})?$/.test(texto) || !(Number(texto) > 0)) {
      avisar("Cantidad inválida: usa un número mayor a 0 con hasta 3 decimales");
      $("cantidadInput").select();
      return;
    }
    var cola = leerCola();
    cola.push({ zona: $("zonaSelect").value, textoZona: $("zonaSelect").selectedOptions[0].text,
      textoPareja: $("parejaSelect").selectedOptions[0].text, datos: {
      uuid: uuid(), id_pareja: Number($("parejaSelect").value),
      conteo: Number($("conteoSelect").value), codigo: codigo, cantidad: texto,
      unidad: unidad, talla: $("tallaInput").value.trim(),
    } });
    guardarCola(cola);
    // La unidad se conserva para la siguiente lectura; lo demás se limpia.
    $("codigoInput").value = "";
    $("cantidadInput").value = "";
    $("tallaInput").value = "";
    $("codigoInput").focus();
    enviarCola();
  }

  // ---------- Tabla ----------
  async function cargarLecturas() {
    var mio = ++turno;
    var z = $("zonaSelect").value, c = $("conteoSelect").value, p = $("parejaSelect").value;
    var filas = [];
    // Nunca dejar en pantalla filas de otra zona, pareja o conteo.
    var contexto = [z, c, p].join("|");
    if ($("tablaProductos").dataset.contexto !== contexto) {
      $("tablaProductos").innerHTML = "";
      $("totalProductos").textContent = 0;
      $("tablaProductos").dataset.contexto = contexto;
    }
    if (z && c && p) {
      try { filas = await api("/zonas/" + z + "/lecturas?conteo=" + c + "&id_pareja=" + p); }
      catch (e) { if (mio === turno) avisar(e); return; }
    }
    if (mio !== turno) return; // llegó tarde: ya se cambió de zona
    $("totalProductos").textContent = filas.length;
    // Si alguien está escribiendo un SKU, no se le borra al recargar la tabla.
    var activo = document.activeElement;
    var escribiendo = activo && activo.classList.contains("input-sku") && !activo.dataset.enviando
      ? { codigo: activo.dataset.codigo, anterior: activo.dataset.anterior, valor: activo.value } : null;
    var terminada = esTerminada();
    $("tablaProductos").innerHTML = filas.map(function (f) {
      var cod = escapeHtml(f.codigo), sku = escapeHtml(f.sku);
      var celdaSku = sku, celdaRefHtml = escapeHtml(f.referencia), clase = "";
      if (terminada) {
        celdaSku = '<input type="text" class="input-sku" autocomplete="off" placeholder="Escribe el SKU" value="' + sku +
          '" data-codigo="' + cod + '" data-anterior="' + sku + '" aria-label="SKU de ' + cod + '" />';
        celdaRefHtml = '<span class="ref-celda' + (f.sku ? "" : " pendiente") + '">' +
          (f.sku ? escapeHtml(f.referencia) : "Escribe el SKU") + "</span>";
        if (!f.sku) clase = ' class="fila-pendiente"';
      }
      var celdas = materia ? [cod, sku] : [cod, celdaSku, celdaRefHtml];
      return "<tr" + clase + ' data-referencia="' + escapeHtml(f.referencia) + '"><td>' + celdas.join("</td><td>") +
        "</td><td>" + escapeHtml(f.talla) + "</td><td><strong>" + Number(f.cantidad) + "</strong></td><td>" +
        '<button data-editar="' + cod + '" data-sku="' + sku + '" data-cantidad="' + Number(f.cantidad) + '" aria-label="Editar ' + cod + '">✏️</button>' +
        '<button data-borrar="' + cod + '" data-sku="' + sku + '" aria-label="Eliminar ' + cod + '">🗑️</button></td></tr>';
    }).join("");
    if (escribiendo) {
      var mismo = Array.prototype.find.call($("tablaProductos").querySelectorAll(".input-sku"), function (x) {
        return x.dataset.codigo === escribiendo.codigo && x.dataset.anterior === escribiendo.anterior;
      });
      if (mismo) {
        mismo.value = escribiendo.valor;
        mismo.focus();
        verReferencia(mismo);
      }
    }
  }

  // En zonas TERMINADA el producto es código + SKU: el SKU identifica la fila.
  function datosActuales(codigo, sku) {
    var d = { uuid: uuid(), id_pareja: Number($("parejaSelect").value), conteo: Number($("conteoSelect").value), codigo: codigo };
    if (esTerminada()) d.sku = sku;
    if (materia) d.unidad = sku; // en Materia Prima la unidad identifica la fila
    return d;
  }

  // SKU editable en la fila (solo zonas TERMINADA).
  var pausasSku = new WeakMap();
  $("tablaProductos").addEventListener("input", function (ev) {
    var input = ev.target;
    if (!input.classList.contains("input-sku")) return;
    clearTimeout(pausasSku.get(input));
    pausasSku.set(input, setTimeout(function () { verReferencia(input); }, 300));
  });
  $("tablaProductos").addEventListener("keydown", function (ev) {
    if (ev.key !== "Enter") return;
    var t = ev.target;
    if (t.classList.contains("input-sku")) { ev.preventDefault(); guardarSku(t); }
    if (t.classList.contains("select-ref")) { ev.preventDefault(); guardarSku(t.closest("tr").querySelector(".input-sku")); }
  });
  $("tablaProductos").addEventListener("change", function (ev) {
    var t = ev.target;
    if (t.classList.contains("input-sku")) guardarSku(t);
    if (t.classList.contains("select-ref")) guardarSku(t.closest("tr").querySelector(".input-sku"));
  });

  $("tablaProductos").addEventListener("click", async function (ev) {
    var b = ev.target.closest("button");
    if (!b) return;
    var zona = $("zonaSelect").value;
    if (leerCola().length) { avisar("Espera a que se envíen las lecturas pendientes."); return; }
    try {
      if (b.dataset.editar) {
        var datos = datosActuales(b.dataset.editar, b.dataset.sku);
        var n = prompt("Nueva cantidad:", b.dataset.cantidad);
        if (n === null) return;
        datos.cantidad_total = n;
        await api("/zonas/" + zona + "/lecturas", cuerpo("PUT", datos));
      } else {
        var d = datosActuales(b.dataset.borrar, b.dataset.sku);
        if (!confirm("¿Estás seguro de que deseas eliminar este registro? Esta acción no se puede deshacer.\n\nCódigo " +
          d.codigo + (d.sku ? " · SKU " + d.sku : ""))) return;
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
      if (x.tipo === "TERMINADA") return "<li><span>" + n + '</span><small class="zona-fija">🔒 Fija</small></li>';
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
    var previaZona = $("zonaSelect").value, previaPareja = $("parejaSelect").value;
    zonas = []; parejas = [];
    // Vaciar antes de pedir: si la red falla, no queda la zona de otro inventario.
    opciones($("zonaSelect"), "📦 Zona", []);
    opciones($("parejaSelect"), "👥 Pareja", []);
    pintarAdmin("listaZonas", "zonas", []);
    pintarAdmin("listaParejas", "parejas", []);
    cargarLecturas();
    if (inv) {
      var r = await Promise.all([api("/inventarios/" + inv + "/zonas"), api("/inventarios/" + inv + "/parejas")]);
      if (inv !== $("inventarioSelect").value) return;
      zonas = r[0]; parejas = r[1];
      // En /inicial no se muestran las zonas TERMINADA 1 a 4. El nombre cubre
      // un backend que todavía no envía el tipo.
      if (sinTerminadas) {
        zonas = zonas.filter(function (x) {
          return x.tipo !== "TERMINADA" && !/^TERMINADA [1-4]$/i.test(String(x.nombre).trim());
        });
      }
    }
    opciones($("zonaSelect"), "📦 Zona", zonas);
    opciones($("parejaSelect"), "👥 Pareja", parejas);
    if (zonas.some(function (x) { return String(x.id) === previaZona; })) $("zonaSelect").value = previaZona;
    if (parejas.some(function (x) { return String(x.id) === previaPareja; })) $("parejaSelect").value = previaPareja;
    pintarAdmin("listaZonas", "zonas", zonas);
    pintarAdmin("listaParejas", "parejas", parejas);
    pintarEstado();
    pintarModoZona();
    cargarLecturas();
  }
  async function cargarInventarios(elegir) {
    var lista = await api("/inventarios?tipo=" + TIPO);
    opciones($("inventarioSelect"), "📋 Inventario", lista);
    // Cada pantalla muestra solo sus inventarios: uno creado en Producción no sale aquí.
    if (!lista.length && materia) {
      mostrarToast("No hay inventarios de Materia Prima. Un administrador debe crearlo en esta pantalla (/materia), " +
        "no en Inventario Producción.", "warning");
    }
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
        var nombre = prompt("Nombre del nuevo inventario de " + (materia ? "MATERIA PRIMA" : "PRODUCCIÓN") + ":");
        if (!nombre) return;
        var nuevo = await api("/inventarios", cuerpo("POST", { nombre: nombre, tipo: TIPO }));
        mostrarToast("Inventario de " + (materia ? "Materia Prima" : "Producción") + " creado: " + nombre, "success");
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
      descargarBlob(await r.blob(), (materia ? "MateriaPrima_" : "Produccion_") + z.selectedOptions[0].text.replace(/[^\p{L}\p{N}]+/gu, "_") + "_Conteo" + c + ".xlsx");
    } catch (e) { avisar(e); return; }
    // Exportado: la pantalla queda limpia para la siguiente zona.
    // Las lecturas siguen guardadas en el servidor para el validador.
    z.value = "";
    $("conteoSelect").value = "";
    pintarModoZona();
    pintarEstado();
    cargarLecturas();
    mostrarToast("Excel descargado. Selecciona la siguiente zona y conteo.", "success");
  });

  // ---------- Eventos ----------
  $("codigoInput").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); escanear(); }
  });
  // Materia Prima: Enter en la cantidad registra la lectura.
  if (materia) {
    $("cantidadInput").addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); escanear(); }
    });
  }
  $("codigoInput").addEventListener("input", function () {
    // Hay códigos de 14 números: se espera a que el lector termine de escribir.
    clearTimeout(pausa);
    if (materia) return; // aquí siempre falta la cantidad: se registra con Enter
    if (new RegExp("^\\d{" + LARGO_AUTOMATICO + ",}$").test($("codigoInput").value.trim())) pausa = setTimeout(escanear, 400);
  });
  $("inventarioSelect").addEventListener("change", function () {
    localStorage.setItem(CLAVE_INV, $("inventarioSelect").value);
    cargarListas().catch(avisar);
  });
  ["parejaSelect", "conteoSelect", "zonaSelect"].forEach(function (id) {
    $(id).addEventListener("change", function () { pintarEstado(); cargarLecturas(); });
  });
  $("zonaSelect").addEventListener("change", pintarModoZona);
  window.addEventListener("online", enviarCola);
  setInterval(function () { if (leerCola().length) enviarCola(); }, 5000);

  $("adminCard").hidden = !esAdmin;
  $("enlaceValidador").hidden = !esAdmin;
  pintarCola();
  pintarRechazadas();
  cargarInventarios().then(enviarCola).catch(avisar);
})();
