/* Gian Carlos ADSO */
// Inventario Producción: los conteos se guardan en el servidor.
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var LARGO_AUTOMATICO = 13;
  // Los dos últimos dígitos del código son la talla. El servidor valida lo mismo.
  // Van de 33 a 48; en la zona Terceros, desde la 6 (el código termina en 06).
  function tallaMinima() {
    var z = zonaActual();
    return z && z.tipo !== "TERMINADA" && /\bterceros?\b/i.test(z.nombre) ? 6 : 33;
  }
  function tallaValida(codigo) {
    var t = codigo.slice(-2);
    return codigo.length > 2 && /^\d{2}$/.test(t) && Number(t) >= tallaMinima() && Number(t) <= 48;
  }
  // Se puede contar sin iniciar sesión. Con sesión de administrador se ven más opciones.
  var payload = leerPayloadToken() || {};
  if (payload.id_usuario) verificarTokenAlCargar();

  var esAdmin = payload.rol === "ADMINISTRADOR";
  // Una sola cola por equipo: se envía con o sin sesión.
  var CLAVE_COLA = "invprod_pendientes_equipo";
  var CLAVE_RECH = "invprod_rechazadas_equipo";
  // /materia usa esta pantalla para Materia Prima: los datos del producto salen del
  // catálogo, cantidades con hasta 3 decimales y sin la regla de talla 33-48.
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

  var PENDIENTE_SKU = "Pendiente de SKU";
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
      pintarRef(input, anterior ? "" : "pendiente", anterior ? tr.dataset.referencia : PENDIENTE_SKU);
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

  // Guarda el SKU de esa fila. El servidor la suma con la que ya tenga ese código y SKU.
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
    var datos = datosActuales(input.dataset.codigo, anterior, input.dataset.id);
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
    if (materia) { verProducto(); escanearMateria(codigo); return; }
    if (!tallaValida(codigo)) {
      avisar("El código de barras no contiene una talla válida. Solo se permiten tallas entre " + tallaMinima() + " y 48.");
      $("codigoInput").select();
      return;
    }
    var texto = $("cantidadInput").value.trim().replace(",", ".") || "1";
    var cantidad = Number(texto);
    if (!(cantidad > 0) || !Number.isInteger(cantidad * 2)) { avisar("Cantidad inválida: usa enteros o ,5"); return; }
    // En TERMINADA no se envía SKU: cada lectura queda en su propia fila,
    // pendiente hasta que se le escriba el SKU en la tabla.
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
    if (codigo.length < 3 || codigo.length > 50) { avisar("El código no es válido"); $("codigoInput").select(); return; }
    var texto = $("cantidadInput").value.trim().replace(",", ".");
    // Falta la cantidad: se espera. Si faltan datos del producto, se piden antes.
    if (!texto) { (document.activeElement === $("cantidadInput") ? $("cantidadInput") : campoSiguiente()).focus(); return; }
    var malo = camposManuales().find(function (x) { return pareceCodigo($(x.id).value, codigo); });
    if (malo) { avisar(MENSAJE_CODIGO_EN_TEXTO); $(malo.id).select(); return; }
    if (!/^\d+(\.\d{1,3})?$/.test(texto) || !(Number(texto) > 0) || Number(texto) > 1000000) {
      avisar("Cantidad inválida: usa un número mayor a 0, hasta 1.000.000 y con máximo 3 decimales");
      $("cantidadInput").select();
      return;
    }
    var cola = leerCola();
    cola.push({ zona: $("zonaSelect").value, textoZona: $("zonaSelect").selectedOptions[0].text,
      textoPareja: $("parejaSelect").selectedOptions[0].text, datos: {
      uuid: uuid(), id_pareja: Number($("parejaSelect").value),
      conteo: Number($("conteoSelect").value), codigo: codigo, cantidad: texto,
    } });
    camposManuales().forEach(function (x) {
      var valor = $(x.id).value.trim();
      if (valor) cola[cola.length - 1].datos[x.campo] = valor;
    });
    guardarCola(cola);
    $("codigoInput").value = "";
    $("cantidadInput").value = "";
    verProducto();
    $("codigoInput").focus();
    enviarCola();
  }

  // Muestra el producto del catálogo antes de escribir la cantidad. Solo informa:
  // al registrar, el servidor vuelve a consultarlo. Sin red se puede seguir contando.
  var codigoVisto = "";

  // Referencia y descripción: se habilitan solo si el producto no las tiene.
  var MANUALES = [{ id: "referenciaInput", campo: "referencia" }, { id: "descripcionInput", campo: "descripcion" }];
  var MENSAJE_CODIGO_EN_TEXTO = "Eso parece un código de barras, no una referencia o descripción. Corrígelo o déjalo vacío.";
  var codigoManual = ""; // código al que pertenecen los campos que están a la vista
  function camposManuales() { return MANUALES.filter(function (x) { return !$(x.id).hidden; }); }
  function pareceCodigo(texto, codigo) {
    var t = texto.trim().toUpperCase();
    return !!t && (t === codigo || /^\d{12,}$/.test(t));
  }
  function campoSiguiente() {
    var falta = camposManuales().find(function (x) { return !$(x.id).value.trim(); });
    return $(falta ? falta.id : "cantidadInput");
  }
  function pintarManuales(codigo, r) {
    var mismo = codigo === codigoManual;
    codigoManual = codigo;
    MANUALES.forEach(function (x) {
      var input = $(x.id), editable = !!r && (r.editables || []).indexOf(x.campo) !== -1;
      // Si es el mismo código, se respeta lo que ya se estaba escribiendo.
      if (!(mismo && editable && !input.hidden)) input.value = editable && r[x.campo] !== "N/A" ? r[x.campo] : "";
      input.hidden = !editable;
    });
  }

  async function verProducto() {
    var codigo = $("codigoInput").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    var zona = $("zonaSelect").value, llave = codigo + "|" + zona;
    if (llave === codigoVisto) return;
    codigoVisto = llave;
    if (codigo !== codigoManual) pintarManuales(codigo, null);
    var p = $("productoLeido");
    p.className = "producto-leido";
    p.textContent = "";
    if (codigo.length < 3) return;
    var r;
    try { r = await api("/materia/productos/" + codigo + "?zona=" + zona); }
    catch (e) { if (llave === codigoVisto) codigoVisto = ""; return; }
    if (llave !== codigoVisto || !r || !r.codigo) return; // ya se escaneó otro
    if (r.enCatalogo) {
      p.classList.add("encontrado");
      p.textContent = [r.referencia, r.descripcion, "Talla " + r.talla, "UM " + r.sku].join(" · ");
    } else {
      p.classList.add("no-encontrado");
      p.textContent = "No está en el catálogo.";
    }
    pintarManuales(codigo, r);
    var faltan = camposManuales().filter(function (x) { return !$(x.id).value.trim(); });
    if (faltan.length) {
      p.classList.remove("encontrado");
      p.classList.add("no-encontrado");
      p.textContent += (r.enCatalogo ? " — Falta un dato: escríbelo" : " Escribe la referencia y la descripción") +
        ", o sigue con la cantidad y queda en N/A.";
    }
    // Ya se había pasado a la cantidad esperando la respuesta, y aún no se ha escrito nada.
    if (document.activeElement === $("cantidadInput") && !$("cantidadInput").value) campoSiguiente().focus();
  }

  // ---------- UM Compra editable ----------
  var unidades = [];
  async function cargarUnidades() { unidades = (await api("/materia/unidades")) || []; }
  function celdaUnidad(codigo, um) {
    var lista = unidades.indexOf(um) === -1 ? [um].concat(unidades) : unidades;
    return '<select class="select-ref select-um" data-codigo="' + codigo + '" aria-label="UM Compra de ' + codigo + '">' +
      lista.map(function (u) {
        return '<option value="' + escapeHtml(u) + '"' + (u === um ? " selected" : "") + ">" + escapeHtml(u) + "</option>";
      }).join("") + "</select>";
  }
  async function guardarUnidad(select) {
    select.disabled = true;
    try {
      await api("/zonas/" + $("zonaSelect").value + "/lecturas/unidad",
        cuerpo("PUT", { codigo: select.dataset.codigo, unidad: select.value }));
      mostrarToast("UM Compra de " + select.dataset.codigo + " guardada: " + select.value + ". Vale para todo el inventario.", "success");
    } catch (e) { avisar(e); }
    cargarLecturas(); // muestra lo que quedó guardado, también si falló
  }

  // ---------- Referencia y descripción editables en la tabla ----------
  function celdaProducto(f, campo, nombre) {
    var valor = f[campo] === "N/A" ? "" : f[campo];
    if ((f.editables || []).indexOf(campo) === -1) return escapeHtml(f[campo]);
    return '<input type="text" class="input-producto" autocomplete="off" maxlength="' + (campo === "referencia" ? 150 : 200) +
      '" placeholder="Escribe la ' + nombre + '" value="' + escapeHtml(valor) + '" data-anterior="' + escapeHtml(valor) +
      '" data-codigo="' + escapeHtml(f.codigo) + '" data-campo="' + campo + '" aria-label="' +
      nombre.charAt(0).toUpperCase() + nombre.slice(1) + " de " + escapeHtml(f.codigo) + '" />';
  }
  // Se guarda al salir del campo. Si falla, lo escrito queda en pantalla.
  async function guardarProducto(input) {
    var valor = input.value.replace(/\s+/g, " ").trim().toUpperCase();
    if (input.dataset.enviando || valor === input.dataset.anterior) return;
    if (pareceCodigo(valor, input.dataset.codigo)) { avisar(MENSAJE_CODIGO_EN_TEXTO); return; }
    var datos = { codigo: input.dataset.codigo };
    datos[input.dataset.campo] = valor;
    input.dataset.enviando = "1";
    try {
      await api("/zonas/" + $("zonaSelect").value + "/lecturas/producto", cuerpo("PUT", datos));
    } catch (e) {
      delete input.dataset.enviando;
      avisar(e);
      return;
    }
    mostrarToast("Guardado para " + input.dataset.codigo + " en todo el inventario.", "success");
    cargarLecturas();
  }

  // ---------- Catálogo (administrador) ----------
  async function verCatalogo() {
    var r = await api("/materia/catalogo");
    $("catalogoEstado").textContent = r.productos
      ? r.productos + " productos. Última actualización: " + new Date(r.actualizado).toLocaleString("es-CO")
      : "El catálogo está vacío: todos los productos se registrarán con N/A hasta que lo importes.";
  }
  async function importarCatalogo() {
    var input = $("catalogoArchivo"), archivo = input.files[0];
    if (!archivo) return;
    if (!/\.xlsx$/i.test(archivo.name)) { avisar("Selecciona un archivo Excel .xlsx"); input.value = ""; return; }
    if (archivo.size > 5 * 1024 * 1024) { avisar("El archivo pesa más de 5 MB."); input.value = ""; return; }
    if (!confirm("¿Importar el catálogo desde " + archivo.name + "?")) { input.value = ""; return; }
    input.disabled = true;
    $("catalogoEstado").textContent = "Importando…";
    try {
      var r = await api("/materia/catalogo", { method: "POST", timeout: 60000, body: archivo,
        headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } });
      mostrarToast("Catálogo importado: " + r.nuevos + " nuevos, " + r.actualizados + " actualizados y " +
        r.sinCambios + " sin cambios.", "success");
      if (r.numericos) {
        mostrarToast(r.numericos + " código(s) venían como número y no como texto. Si empezaban por cero, Excel se lo quitó: revísalos.", "warning");
      }
    } catch (e) { avisar(e); }
    input.value = "";
    input.disabled = false;
    codigoVisto = "";
    try { await verCatalogo(); await cargarUnidades(); } catch (e) { avisar(e); }
    cargarLecturas();
  }

  // ---------- Tabla ----------
  // `id` solo viene en las filas de TERMINADA sin SKU: dice cuál lectura es.
  function botones(cod, sku, cantidad, id) {
    var fila = '" data-sku="' + sku + '" data-id="' + (Number(id) || "");
    return '<button data-editar="' + cod + fila + '" data-cantidad="' + Number(cantidad) + '" aria-label="Editar ' + cod + '">✏️</button>' +
      '<button data-borrar="' + cod + fila + '" aria-label="Eliminar ' + cod + '">🗑️</button>';
  }
  var pintando = false;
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
    // En TERMINADA el mismo código puede tener varias filas sin SKU: cuenta una vez.
    $("totalProductos").textContent = new Set(filas.map(function (f) { return f.codigo + "|" + f.sku; })).size;
    // Si alguien está escribiendo un SKU, no se le borra al recargar la tabla.
    var activo = document.activeElement;
    var escribiendo = activo && (activo.classList.contains("input-sku") || activo.classList.contains("input-producto")) && !activo.dataset.enviando
      ? { codigo: activo.dataset.codigo, id: activo.dataset.id, anterior: activo.dataset.anterior, campo: activo.dataset.campo, valor: activo.value,
        desde: activo.selectionStart, hasta: activo.selectionEnd } : null;
    var terminada = esTerminada();
    pintando = true; // quitar el campo activo no cuenta como salir de él
    $("tablaProductos").innerHTML = filas.map(function (f) {
      var cod = escapeHtml(f.codigo), sku = escapeHtml(f.sku);
      var celdaSku = sku, celdaRefHtml = escapeHtml(f.referencia), clase = "";
      if (terminada) {
        celdaSku = '<input type="text" class="input-sku" autocomplete="off" placeholder="Escribe el SKU" value="' + sku +
          '" data-codigo="' + cod + '" data-anterior="' + sku + '" data-id="' + (Number(f.id) || "") + '" aria-label="SKU de ' + cod + '" />';
        celdaRefHtml = '<span class="ref-celda' + (f.sku ? "" : " pendiente") + '">' +
          (f.sku ? escapeHtml(f.referencia) : PENDIENTE_SKU) + "</span>";
        if (!f.sku) clase = ' class="fila-pendiente"';
      }
      if (materia) {
        return "<tr><td>" + [cod, celdaProducto(f, "referencia", "referencia"), celdaProducto(f, "descripcion", "descripción"), escapeHtml(f.talla), celdaUnidad(cod, f.sku),
          "<strong>" + Number(f.cantidad) + "</strong>", escapeHtml(zonaActual().nombre), botones(cod, sku, f.cantidad)].join("</td><td>") + "</td></tr>";
      }
      var celdas = [cod, celdaSku, celdaRefHtml];
      return "<tr" + clase + ' data-referencia="' + escapeHtml(f.referencia) + '"><td>' + celdas.join("</td><td>") +
        "</td><td>" + celdaTalla(f) + "</td><td><strong>" + Number(f.cantidad) + "</strong></td><td>" +
        botones(cod, sku, f.cantidad, f.id) + "</td></tr>";
    }).join("");
    pintando = false;
    if (escribiendo) {
      var mismo = Array.prototype.find.call($("tablaProductos").querySelectorAll(".input-sku, .input-producto"), function (x) {
        return x.dataset.codigo === escribiendo.codigo && x.dataset.campo === escribiendo.campo &&
          (x.dataset.campo || (x.dataset.anterior === escribiendo.anterior && x.dataset.id === escribiendo.id));
      });
      if (mismo) {
        mismo.value = escribiendo.valor;
        mismo.focus();
        if (escribiendo.campo) mismo.setSelectionRange(escribiendo.desde, escribiendo.hasta);
        else verReferencia(mismo);
      }
    }
  }

  // En zonas TERMINADA el producto es código + SKU: el SKU identifica la fila.
  // Sin SKU puede haber varias filas del mismo código: las distingue `id`.
  function datosActuales(codigo, sku, id) {
    var d = { uuid: uuid(), id_pareja: Number($("parejaSelect").value), conteo: Number($("conteoSelect").value), codigo: codigo };
    if (esTerminada()) d.sku = sku;
    if (esTerminada() && !sku && id) d.id_lectura = Number(id);
    return d;
  }

  // Zonas TERMINADA: solo con el SKU 444 se escoge la talla. El servidor valida lo mismo.
  var SKU_TALLA_LIBRE = "444", TALLA_LIBRE_MIN = 34, TALLA_LIBRE_MAX = 48;
  function celdaTalla(f) {
    if (!esTerminada() || f.sku !== SKU_TALLA_LIBRE) return escapeHtml(f.talla);
    var tallas = [];
    for (var t = TALLA_LIBRE_MIN; t <= TALLA_LIBRE_MAX; t++) tallas.push(String(t));
    // Si el código trae otra talla (33), se muestra sin poder escogerla de nuevo.
    var fuera = tallas.indexOf(f.talla) === -1
      ? '<option value="" selected disabled>' + escapeHtml(f.talla) + "</option>" : "";
    return '<select class="select-ref select-talla" data-codigo="' + escapeHtml(f.codigo) +
      '" aria-label="Talla de ' + escapeHtml(f.codigo) + '">' + fuera + tallas.map(function (t) {
        return '<option value="' + t + '"' + (t === f.talla ? " selected" : "") + ">" + t + "</option>";
      }).join("") + "</select>";
  }
  async function guardarTalla(select) {
    // Con lecturas sin enviar, el cambio podría llegar antes que ellas.
    if (leerCola().length) { avisar("Espera a que se envíen las lecturas pendientes."); cargarLecturas(); return; }
    var datos = datosActuales(select.dataset.codigo, SKU_TALLA_LIBRE);
    datos.talla = select.value;
    select.disabled = true;
    try {
      await api("/zonas/" + $("zonaSelect").value + "/lecturas/talla", cuerpo("PUT", datos));
      mostrarToast("Talla de " + datos.codigo + " guardada: " + datos.talla + ".", "success");
    } catch (e) { avisar(e); }
    cargarLecturas(); // muestra lo que quedó guardado, también si falló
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
    if (t.classList.contains("input-producto")) { // pasa al otro dato si falta, o vuelve al código
      ev.preventDefault();
      var otro = Array.prototype.find.call(t.closest("tr").querySelectorAll(".input-producto"), function (x) {
        return x !== t && !x.value.trim();
      });
      (t.value.trim() && otro ? otro : $("codigoInput")).focus();
      return;
    }
    if (t.classList.contains("input-sku")) { ev.preventDefault(); guardarSku(t); }
    if (t.classList.contains("select-talla")) return; // Enter abre la lista
    if (t.classList.contains("select-ref")) { ev.preventDefault(); guardarSku(t.closest("tr").querySelector(".input-sku")); }
  });
  $("tablaProductos").addEventListener("focusout", function (ev) {
    if (!pintando && ev.target.isConnected && ev.target.classList.contains("input-producto")) guardarProducto(ev.target);
  });
  $("tablaProductos").addEventListener("change", function (ev) {
    var t = ev.target;
    if (t.classList.contains("select-um")) { guardarUnidad(t); return; }
    if (t.classList.contains("select-talla")) { guardarTalla(t); return; }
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
        var datos = datosActuales(b.dataset.editar, b.dataset.sku, b.dataset.id);
        var n = prompt("Nueva cantidad:", b.dataset.cantidad);
        if (n === null) return;
        datos.cantidad_total = n;
        await api("/zonas/" + zona + "/lecturas", cuerpo("PUT", datos));
      } else {
        var d = datosActuales(b.dataset.borrar, b.dataset.sku, b.dataset.id);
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
    // Enter en referencia o descripción pasa al campo que sigue, aunque quede vacío.
    MANUALES.forEach(function (x, i) {
      $(x.id).addEventListener("keydown", function (e) {
        if (e.key !== "Enter") return;
        e.preventDefault();
        if (pareceCodigo($(x.id).value, codigoManual)) { avisar(MENSAJE_CODIGO_EN_TEXTO); $(x.id).select(); return; }
        var sigue = MANUALES.slice(i + 1).find(function (y) { return !$(y.id).hidden; });
        $(sigue ? sigue.id : "cantidadInput").focus();
      });
    });
  }
  $("codigoInput").addEventListener("input", function () {
    // Hay códigos de 14 números: se espera a que el lector termine de escribir.
    clearTimeout(pausa);
    // Aquí siempre falta la cantidad: se registra con Enter. Solo se consulta el producto.
    if (materia) { pausa = setTimeout(verProducto, 300); return; }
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
  if (materia && esAdmin) {
    $("catalogoArchivo").addEventListener("change", importarCatalogo);
    verCatalogo().catch(function (e) { $("catalogoEstado").textContent = "No se pudo consultar el catálogo: " + e.message; });
  }
  if (materia) cargarUnidades().then(cargarLecturas).catch(avisar);
  cargarInventarios().then(enviarCola).catch(avisar);
})();
