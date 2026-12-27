/* Gian ADSO */
/* =========================
   VARIABLES GLOBALES
========================= */
let productos = {};
let totalUnidades = 0;

/* =========================
   TEMPORIZADOR DE TRANSFERENCIA AUTOMÁTICA
   Tiempo fijo definido por el sistema: 2 horas.
========================= */
const TIEMPO_TRANSFERENCIA_AUTOMATICA_MS = 2 * 60 * 60 * 1000;
const CLAVE_TEMPORIZADOR_TRANSFERENCIA = "transferencia_automatica_deadline_2h";

let temporizadorTransferencia = null;
let segundosRestantesTransferencia = TIEMPO_TRANSFERENCIA_AUTOMATICA_MS / 1000;
let transferenciaEnProceso = false;

/* =========================
   CARACTERÍSTICAS VÁLIDAS
   (cargadas desde la base de datos)
========================= */
let CARACTERISTICAS_VALIDAS = [];

async function cargarCaracteristicas() {
  try {
    const data = await apiFetch("/caracter/listar?soloActivas=true");
    CARACTERISTICAS_VALIDAS = (data.body || []).map((c) => c.valor);
  } catch (err) {
    console.error("Error al cargar características:", err);
    CARACTERISTICAS_VALIDAS = [];
  }
}
/* =========================
   BODEGAS DE TERMINADA
========================= */
function esBodegaTerminada(idBodega) {
  return [6, 24, 25].includes(Number(idBodega));
}

async function resolverProductoTerminada(codigo, idBodegaConsumo) {
  try {
    const data = await apiFetch(
      `/product/consumo-terminada-proceso?codigo_barras=${encodeURIComponent(codigo)}&id_bodega_consumo=${idBodegaConsumo}`,
    );
    return data.body;
  } catch (err) {
    console.error("Error resolviendo producto terminada:", err);
    return null;
  }
}

/* =========================
   QUÉ PUEDE HACER LA BODEGA
   Lo dice el backend (GET /product/flujo): si transfiere o consume, el tipo
   de movimiento, las bodegas con permiso y si puede devolver.
========================= */
const MOTIVO_MINIMO = 5;
let flujo = null;

function esDevolucion() {
  return Boolean(flujo?.devuelve && document.getElementById("esDevolucion")?.checked);
}

function consumeDeOtra() {
  return flujo?.accion === "CONSUME" && !esDevolucion();
}

function pintarFlujo() {
  const devuelve = esDevolucion();
  const consume = consumeDeOtra();
  const activo = Boolean(flujo?.accion);

  document.getElementById("tipoMovimientoSelect").value = devuelve ? "ENTRADA" : flujo?.tipo || "";
  document.getElementById("devolucion-container").hidden = !flujo?.devuelve;
  document.getElementById("motivo-container").hidden = !devuelve;
  document.getElementById("etiquetaBodega").textContent = devuelve
    ? "Devolver a"
    : consume ? "Consumir de" : "Transferir a";
  document.getElementById("textoMover").textContent = consume
    ? "Realizar Consumo"
    : "Realizar Transferencia";
  document.getElementById("tipoMovimientoAyuda").textContent = activo
    ? "Lo define el sistema según tu bodega."
    : "Tu bodega no tiene movimientos configurados.";
}

/* =========================
   SKU INFORMATIVO (TABLA sku_productos)
   La columna SKU/Descripcion solo se muestra en las bodegas de produccion:
   Corte Materiales (1), Montaje Proceso (2), Guarnecida Proceso (5),
   Montaje Completo (21), Guarnecida Completo (23) y los talleres (7-19).
   El SKU y la descripcion se consultan al backend (tabla sku_productos).
========================= */
const BODEGAS_CON_SKU = [1, 2, 5, 21, 23];
const SKU_NA = "NA";
const DESC_NA = "N/A";
const SKU_LOTE = 200;

const skuCache = new Map();
let mostrarColumnaSku = false;

function esTaller(idBodega) {
  const id = Number(idBodega);
  return id >= 7 && id <= 19;
}

function bodegaMuestraSku(idBodega) {
  return BODEGAS_CON_SKU.includes(Number(idBodega)) || esTaller(idBodega);
}

function normalizarCodigoSku(codigo) {
  return String(codigo || "")
    .trim()
    .toUpperCase();
}

function normalizarInfoSku(valor) {
  if (valor && typeof valor === "object") {
    return {
      sku: String(valor.sku || SKU_NA).trim() || SKU_NA,
      descripcion: String(valor.descripcion || DESC_NA).trim() || DESC_NA,
    };
  }
  return {
    sku: String(valor || SKU_NA).trim() || SKU_NA,
    descripcion: DESC_NA,
  };
}

function obtenerInfoSku(codigo) {
  return skuCache.get(normalizarCodigoSku(codigo)) || { sku: SKU_NA, descripcion: DESC_NA };
}

function obtenerSku(codigo) {
  return obtenerInfoSku(codigo).sku;
}

function obtenerDescripcionSku(codigo) {
  return obtenerInfoSku(codigo).descripcion;
}

async function consultarSku(codigos) {
  const lista = [...new Set(codigos.map(normalizarCodigoSku).filter(Boolean))];
  const faltantes = lista.filter((codigo) => !skuCache.has(codigo));

  for (let i = 0; i < faltantes.length; i += SKU_LOTE) {
    const lote = faltantes.slice(i, i + SKU_LOTE);

    try {
      const respuesta = await apiFetch("/product/sku", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigos: lote }),
      });

      const encontrados = respuesta?.skus || {};

      lote.forEach((codigo) => {
        skuCache.set(codigo, normalizarInfoSku(encontrados[codigo]));
      });
    } catch (error) {
      // Un fallo de red no debe romper la transferencia: se muestra NA/N-A
      // y no se cachea, para reintentar en la proxima consulta.
      console.error("No se pudo consultar el SKU:", error);
    }
  }

  return Object.fromEntries(lista.map((codigo) => [codigo, obtenerInfoSku(codigo)]));
}

function configurarColumnaSku() {
  mostrarColumnaSku = bodegaMuestraSku(localStorage.getItem("bodega"));

  const tabla = document.getElementById("tablaProductos");
  if (tabla) {
    tabla.classList.toggle("muestra-sku", mostrarColumnaSku);
  }
}

async function cargarSkusDeLista() {
  if (!mostrarColumnaSku) return;

  const codigos = Object.values(productos).map((producto) => producto.codigo);
  if (!codigos.length) return;

  await consultarSku(codigos);

  // Completar las filas que ya se habian renderizado (lista restaurada).
  Object.keys(productos).forEach((clave) => {
    const info = obtenerInfoSku(productos[clave].codigo);
    productos[clave].sku = info.sku;
    productos[clave].descripcionSku = info.descripcion;
    actualizarSkuFila(clave, info);
  });

  guardarListaEnLocalStorage();
}

/* =========================
   PERSISTENCIA LOCAL
========================= */
function guardarListaEnLocalStorage() {
  localStorage.setItem("productos_transferencia", JSON.stringify(productos));
  localStorage.setItem("total_unidades_transferencia", totalUnidades);
}

function restaurarListaDesdeLocalStorage() {
  const productosGuardados = localStorage.getItem("productos_transferencia");
  const totalGuardado = localStorage.getItem("total_unidades_transferencia");

  if (!productosGuardados) return;

  productos = JSON.parse(productosGuardados);
  totalUnidades = normalizarCantidad(totalGuardado) || 0;

  Object.keys(productos).forEach((clave) => {
    productos[clave].cantidad = normalizarCantidad(productos[clave].cantidad);
    crearFilaProducto(clave, productos[clave]);
  });

  actualizarEstadisticas();
}

function restaurarDatosFormulario() {
  const bodegaGuardada = localStorage.getItem("bodega_destino_id");
  if (bodegaGuardada) {
    document.getElementById("id_bodega").value = bodegaGuardada;
  }
}

/* =========================
   INICIALIZACIÓN
========================= */
document.addEventListener("DOMContentLoaded", () => {
  configurarColumnaSku();
  inicializarApp();
  configurarEventos();
  cargarDatosUsuario();
  cargarBodegasUsuario();
  actualizarFecha();
  cargarCaracteristicas();
  cargarSkusDeLista();
});

function inicializarApp() {
  verificarTokenAlCargar();
  actualizarEstadoVacio();
  configurarInputCodigo();
  gestionarCampoCaracteristicas();
  setInterval(actualizarFecha, 60000); // Actualizar cada minuto
  restaurarListaDesdeLocalStorage();
  restaurarBodegasUsadas();
  restaurarDatosFormulario();
  iniciarTemporizadorTransferencia();
}

/* =========================
   TOKEN Y AUTENTICACIÓN
========================= */
/* =========================
   CARGA DE DATOS
========================= */
function cargarDatosUsuario() {
  const usuario = localStorage.getItem("nombre") || "Usuario";
  const bodega = localStorage.getItem("nombre_bodega") || "No asignada";

  document.getElementById("usuario").value = usuario;
  document.getElementById("bodegaActual").value = bodega;
  const usuarioActual = document.getElementById("current-user");
  if (usuarioActual) usuarioActual.textContent = usuario;
  document.getElementById("footer-user").textContent = usuario;
  document.getElementById("footer-bodega").textContent = bodega;
}

async function cargarBodegasUsuario() {
  const selectBodega = document.getElementById("id_bodega");

  try {
    flujo = (await apiFetch("/product/flujo")).body;
  } catch (error) {
    console.error("Error cargando bodegas:", error);
    mostrarNotificacion("No se pudieron cargar tus bodegas. Recarga la página.", "error");
    return;
  }

  // La bodega vigente es la del servidor: pudo cambiar después de iniciar sesión.
  localStorage.setItem("bodega", flujo.id_bodega);
  localStorage.setItem("nombre_bodega", flujo.nombre_bodega);
  cargarDatosUsuario();
  configurarColumnaSku();
  gestionarCampoCaracteristicas();

  selectBodega.replaceChildren(new Option("Seleccione bodega", ""));
  flujo.bodegas.forEach((b) => selectBodega.appendChild(new Option(b.nombre, b.id_bodega)));
  if (flujo.bodegas.length === 1) {
    selectBodega.value = flujo.bodegas[0].id_bodega;
  } else {
    restaurarDatosFormulario();
    if (selectBodega.selectedIndex < 0) selectBodega.value = "";
  }
  pintarFlujo();
}

/* =========================
   GESTIÓN DE CARACTERÍSTICAS
========================= */
function gestionarCampoCaracteristicas() {
  const idBodega = localStorage.getItem("bodega");
  const container = document.getElementById("caracteristicas-container");
  const helpText = document.getElementById("caracteristicas-help");
  const select = document.getElementById("caracteristicas");

  if (!select || !container) return;

  if (Number(idBodega) === 6) {
    select.disabled = false;
    container.style.opacity = "1";
    helpText.style.display = "flex";
    select.classList.add("active");
  } else {
    select.disabled = true;
    container.style.opacity = "0.6";
    helpText.style.display = "none";
    select.classList.remove("active");
    select.value = "";
  }
}

/* =========================
   GESTIÓN DE PRODUCTOS
====================5===== */
function configurarInputCodigo() {
  const input = document.getElementById("codigo_producto");
  if (!input) return;

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const codigo = input.value.trim();
      if (codigo) {
        agregarProducto(codigo);
        input.value = "";
        input.focus();
      }
    }
  });

  input.addEventListener("input", (e) => {
    // Auto-trim y validación
    e.target.value = e.target.value.trim();
  });
}

async function agregarProducto(codigo) {
  if (!validarDatosAntesAgregar()) return;
  if (!codigo) {
    mostrarNotificacion("Ingrese un código válido", "warning");
    return;
  }

  if (CARACTERISTICAS_VALIDAS.length === 0) {
    await cargarCaracteristicas();
  }

  const usuario = document.getElementById("usuario").value;
  const bodegaOrigen = document.getElementById("bodegaActual").value;
  const bodegaDestinoSelect = document.getElementById("id_bodega");
  const bodegaDestino = bodegaDestinoSelect.selectedOptions[0]?.text || "N/A";
  const tipoMovimiento = document.getElementById("tipoMovimientoSelect").value;

  // Si el origen es Terminada Completo (25), el código ingresado puede ser
  // un barcode: resolverlo al producto real y consumir uno por uno
  const idBodegaOrigen = Number(localStorage.getItem("bodega"));
  let codigoResuelto = codigo;

  const cantidadInput = document.getElementById("cantidad_manual");
  let cantidad;
  if (idBodegaOrigen === 25) {
    // Desde Terminada Completo se cuenta el par completo: 1 por lectura
    cantidad = 1;
  } else {
    // Por defecto cada lectura suma media unidad (una lengua de zapato).
    cantidad = normalizarCantidad(cantidadInput.value);
    if (cantidad <= 0) cantidad = 0.5;
  }

  if (idBodegaOrigen === 25) {
    const resuelto = await resolverProductoTerminada(codigo, bodegaDestinoSelect.value);
    if (resuelto && resuelto.codigo_producto) {
      codigoResuelto = resuelto.codigo_producto;

      if (resuelto.stock_disponible <= 0) {
        mostrarNotificacion(`Sin stock en ${bodegaDestino}`, "error");
        return;
      }
    }
  }

  const caracteristicasInput = document.getElementById("caracteristicas");
  let caracteristicas =
    caracteristicasInput?.value.trim().toUpperCase() || "";

  // SOLO validar características en estas bodegas
  if (esBodegaTerminada(idBodegaOrigen) && idBodegaOrigen !== 25) {
    if (!CARACTERISTICAS_VALIDAS.includes(caracteristicas)) {
      mostrarNotificacion("La característica ingresada no existe", "error");
      caracteristicasInput.focus();
      return;
    }
  } else {
    // en otras bodegas no se usa característica
    caracteristicas = "";
  }
  const fecha = formatearFechaCompleta();

  // Validar stock y, en paralelo, resolver el SKU informativo (si aplica).
  const [stockDisponible] = await Promise.all([
    validarStockDisponible(codigoResuelto, cantidad),
    mostrarColumnaSku ? consultarSku([codigoResuelto]) : Promise.resolve(),
  ]);

  if (stockDisponible === null) {
    mostrarNotificacion(
      "No se pudo verificar el stock (servidor ocupado o sin conexión). Intente de nuevo.",
      "error",
    );
    return;
  }

  if (!stockDisponible) {
    mostrarNotificacion("Stock insuficiente para este producto", "error");
    return;
  }

  // Una devolución va en su propia fila, con su defecto.
  const devolucion = esDevolucion();
  const motivo = devolucion ? document.getElementById("motivoDevolucion").value.trim() : "";
  const clave = `${codigoResuelto}_${bodegaDestinoSelect.value}_${caracteristicas}${devolucion ? `_DEV_${motivo.replace(/[^\p{L}\p{N}]+/gu, "-")}` : ""}`;

  if (productos[clave]) {
    productos[clave].cantidad = normalizarCantidad(
      productos[clave].cantidad + cantidad,
    );
    actualizarFilaProducto(clave, productos[clave]);
    moverFilaInicio(clave);
  } else {
    const talla = obtenerTallaDesdeCodigo(codigoResuelto);

    const infoSku = obtenerInfoSku(codigoResuelto);
    productos[clave] = {
      codigo: codigoResuelto,
      usuario,
      bodegaOrigen,
      bodegaDestino,
      tipoMovimiento,
      devolucion,
      motivo,
      caracteristicas,
      fecha,
      cantidad,
      talla,
      sku: infoSku.sku,
      descripcionSku: infoSku.descripcion,
      idBodegaDestino: bodegaDestinoSelect.value,
      codigoBarras: idBodegaOrigen === 25 ? codigo : "",
    };

    crearFilaProducto(clave, productos[clave]);
  }

  totalUnidades = normalizarCantidad(totalUnidades + cantidad);
  actualizarEstadisticas();
  cantidadInput.value = "";

  guardarListaEnLocalStorage();
  mostrarNotificacion(`Producto ${codigoResuelto} agregado`, "success");
}

function validarDatosAntesAgregar() {
  const bodegaDestino = document.getElementById("id_bodega").value;
  const tipoMovimiento = document.getElementById("tipoMovimientoSelect").value;

  if (!tipoMovimiento) {
    mostrarNotificacion("Tu bodega no tiene movimientos configurados", "warning");
    return false;
  }

  if (!bodegaDestino) {
    mostrarNotificacion("Seleccione una bodega", "warning");
    return false;
  }

  const motivo = document.getElementById("motivoDevolucion");
  if (esDevolucion() && motivo.value.trim().length < MOTIVO_MINIMO) {
    mostrarNotificacion(
      `Escribe el defecto encontrado en la inspección (mínimo ${MOTIVO_MINIMO} caracteres)`,
      "warning",
    );
    motivo.focus();
    return false;
  }

  return true;
}

async function validarStockDisponible(codigo, cantidad) {
  const idBodegaOrigen = Number(localStorage.getItem("bodega"));

  if (idBodegaOrigen === 25) return true;

  const bodegaActual = document.getElementById("bodegaActual")?.value || "";
  const bodegaDestinoSelect = document.getElementById("id_bodega");
  const bodegaDestino = bodegaDestinoSelect.selectedOptions[0]?.text || "";

  // Al consumir, el producto sale de la otra bodega; al transferir o devolver,
  // de la propia.
  const bodegaAConsultar = consumeDeOtra() ? bodegaDestino : bodegaActual;

  try {
    const data = await apiFetch(
      `/product/stock?codigo_producto=${encodeURIComponent(codigo)}`,
    );

    const stock = (data.body || []).find(
      (s) => (s.bodega || "").toLowerCase() === bodegaAConsultar.toLowerCase(),
    );

    if (!stock) return false;

    // cantidad_disponible viene de MySQL como cadena DECIMAL("19999.5");
    // sin Number() la comparación podía fallar o comparar texto.
    return Number(stock.cantidad_disponible) >= Number(cantidad);
  } catch (error) {
    // El endpoint responde 404 cuando el producto no tiene ninguna fila de
    // inventario: eso sí es "sin stock". Cualquier otro fallo (429 del
    // limitador, timeout, 500) NO debe disfrazarse de "Stock insuficiente";
    // se devuelve null para que el llamador avise el motivo real.
    if (error && error.status === 404) {
      return false;
    }

    return null;
  }
}

/* =========================
   MANEJO DE LA TABLA
========================= */
function crearFilaProducto(clave, producto) {
  const tbody = document
    .getElementById("tablaProductos")
    .getElementsByTagName("tbody")[0];

  const fila = document.createElement("tr");

  fila.dataset.codigo = clave;

  fila.classList.add(producto.tipoMovimiento.toLowerCase());

  const infoSku = normalizarInfoSku({ sku: producto.sku, descripcion: producto.descripcionSku || obtenerDescripcionSku(producto.codigo) });
  const sku = infoSku.sku;
  const descripcionSku = infoSku.descripcion;
  const skuDesconocido = sku === SKU_NA;

  fila.innerHTML = `
        <td class="col-user" title="Usuario: ${escapeHtml(producto.usuario)}">
            <i class="fas fa-user" aria-hidden="true"></i>
            <span class="visually-hidden">${escapeHtml(producto.usuario)}</span>
        </td>
        <td>${escapeHtml(producto.bodegaOrigen)}</td>
        <td>${escapeHtml(producto.bodegaDestino)}</td>

        <td class="cantidad">
            <div class="quantity-control">
                <button class="qty-btn minus" data-codigo="${escapeHtml(clave)}">-</button>
                <span>${escapeHtml(formatearCantidad(producto.cantidad))}</span>
                <button class="qty-btn plus" data-codigo="${escapeHtml(clave)}">+</button>
            </div>
        </td>

        <td><span class="badge">${escapeHtml(producto.codigo)}</span></td>
        <td class="col-sku"><span class="badge ${skuDesconocido ? "badge-sku-na" : "badge-sku"}">${escapeHtml(sku)}</span></td>
        <td><span class="badge badge-primary">${escapeHtml(producto.talla)}</span></td>
        <td class="col-descripcion-sku" title="${escapeHtml(descripcionSku)}">${escapeHtml(descripcionSku)}</td>
        <td><span class="movement-type"${producto.devolucion ? ` title="${escapeHtml(producto.motivo)}"` : ""}>${escapeHtml(producto.devolucion ? "DEVOLUCIÓN" : producto.tipoMovimiento)}</span></td>
        <td>${escapeHtml(producto.caracteristicas)}</td>
        <td>${escapeHtml(producto.fecha)}</td>

        <td>
            <div class="action-buttons">
                <button class="btn-action btn-edit" data-codigo="${escapeHtml(clave)}" title="Editar">
                    <i class="fas fa-edit"></i>
                </button>

                <button class="btn-action btn-delete" data-codigo="${escapeHtml(clave)}" title="Eliminar">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
        </td>
    `;

  tbody.prepend(fila);

  actualizarEstadoVacio();
}

function moverFilaInicio(clave) {
  const tbody = document
    .getElementById("tablaProductos")
    .getElementsByTagName("tbody")[0];

  const fila = document.querySelector(`tr[data-codigo="${clave}"]`);

  if (fila) {
    tbody.prepend(fila);
  }
}

function actualizarFilaProducto(clave, producto) {
  const fila = document.querySelector(`tr[data-codigo="${clave}"]`);
  if (fila) {
    const cantidadElement = fila.querySelector(".cantidad span");
    if (cantidadElement) {
      cantidadElement.textContent = formatearCantidad(producto.cantidad);
    }
  }
}

function actualizarSkuFila(clave, infoSku) {
  const fila = document.querySelector(`tr[data-codigo="${clave}"]`);
  if (!fila) return;
  const info = normalizarInfoSku(infoSku);
  const celdaSku = fila.querySelector(".col-sku .badge");
  if (celdaSku) {
    celdaSku.textContent = info.sku;
    celdaSku.classList.toggle("badge-sku-na", info.sku === SKU_NA);
    celdaSku.classList.toggle("badge-sku", info.sku !== SKU_NA);
  }
  const celdaDesc = fila.querySelector(".col-descripcion-sku");
  if (celdaDesc) {
    celdaDesc.textContent = info.descripcion;
    celdaDesc.title = info.descripcion;
    celdaDesc.classList.toggle("desc-na", info.descripcion === DESC_NA);
  }
}

function eliminarProducto(codigo) {
  if (!productos[codigo]) return;

  totalUnidades = normalizarCantidad(totalUnidades - productos[codigo].cantidad);
  delete productos[codigo];

  const fila = document.querySelector(`tr[data-codigo="${codigo}"]`);
  if (fila) {
    fila.remove();
  }

  guardarListaEnLocalStorage();
  actualizarEstadisticas();
  mostrarNotificacion("Producto eliminado", "info");
}

function actualizarEstadisticas() {
  const totalProductos = Object.keys(productos).length;

  document.getElementById("totalProductos").textContent = totalProductos;
  document.getElementById("totalItems").textContent = `${totalProductos} items`;
  document.getElementById("totalQuantity").textContent =
    `${formatearCantidad(totalUnidades)} unidades`;
  actualizarEstadoVacio();
}

function actualizarEstadoVacio() {
  const tbody = document
    .getElementById("tablaProductos")
    .getElementsByTagName("tbody")[0];
  const emptyState = document.getElementById("emptyState");

  if (tbody.children.length === 0) {
    emptyState.style.display = "flex";
  } else {
    emptyState.style.display = "none";
  }
}

/* =========================
   TRANSFERENCIA
========================= */
async function transferirProductos() {
  if (transferenciaEnProceso) {
    mostrarNotificacion(
      "Ya hay una transferencia en proceso. Espere a que termine.",
      "warning",
    );
    return;
  }

  transferenciaEnProceso = true;

  try {
    await transferirProductosInterno();
  } finally {
    transferenciaEnProceso = false;
  }
}

async function transferirProductosInterno() {
  const filas = document.querySelectorAll("#tablaProductos tbody tr");
  if (filas.length === 0) {
    mostrarNotificacion("No hay productos para transferir", "warning");
    return;
  }

  const tituloErrorStock = document.getElementById("tituloModalErrorStock");
  if (tituloErrorStock) tituloErrorStock.textContent = "Error de Stock";

  const payload = {
    id_bodega_origen: +localStorage.getItem("bodega"),
    id_bodega_destino: +document.getElementById("id_bodega").value,
    id_usuario: +localStorage.getItem("id_usuario"),
    observaciones: document.getElementById("observaciones").value || "",
  };

  let transferenciasExitosas = 0;
  let transferenciasFallidas = 0;
  let codigosFinalizados = [];

  for (const fila of filas) {
    const clave = fila.dataset.codigo;

    const producto = productos[clave];

    const codigo = producto.codigo;
    const caracteristicas = producto.caracteristicas;

    try {

      if (esBodegaTerminada(payload.id_bodega_origen) && caracteristicas?.trim()) {
        const dataFinalizar = await apiFetch(
          "/product/finalizar-terminada",
          {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              codigo_producto: codigo,
              caracteristica: caracteristicas,
              cantidad: producto.cantidad,
              id_bodega_origen: payload.id_bodega_origen,
              id_bodega_destino:
                producto.idBodegaDestino || payload.id_bodega_destino,
              id_usuario: payload.id_usuario,
              tipo_movimiento: producto.tipoMovimiento,
            }),
          },
        ).catch((error) => error.cuerpo || { error: error.message });

        if (dataFinalizar.error) {
          document.getElementById("mensajeErrorStock").textContent =
            dataFinalizar.error;
          document.getElementById("modalErrorStock").style.display = "flex";
          transferenciasFallidas++;
          continue;
        }

        const nuevoCodigo = dataFinalizar.body?.mensaje || "";
        codigosFinalizados.push(nuevoCodigo);
        transferenciasExitosas++;
        continue;
      }

      // Realizar transferencia
      const result = await apiFetch("/product/transferencia", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...payload,
          tipo_movimiento: producto.tipoMovimiento,
          devolucion: Boolean(producto.devolucion),
          observaciones: producto.devolucion ? producto.motivo : payload.observaciones,
          id_bodega_destino: producto.idBodegaDestino,
          codigo_producto: codigo,
          cantidad: producto.cantidad,
          caracteristicas: producto.caracteristicas,
        }),
      }).catch((error) => error.cuerpo || { error: error.message });

      if (result.error) {
        document.getElementById("mensajeErrorStock").textContent = result.error;
        document.getElementById("modalErrorStock").style.display = "flex";
        transferenciasFallidas++;
        continue;
      }

      transferenciasExitosas++;
    } catch (error) {
      console.error(`Error transferiendo producto ${codigo}:`, error);
      transferenciasFallidas++;
    }
  }

  // Limpiar después de la transferencia
  if (transferenciasExitosas > 0) {
    limpiarLista();

    let mensajeFinal = `${transferenciasExitosas} transferencias completadas exitosamente`;

    if (codigosFinalizados.length > 0) {
      mensajeFinal = `${codigosFinalizados.length} producto(s) finalizado(s) en Terminada`;
      const ultimoCodigo = codigosFinalizados[codigosFinalizados.length - 1];
      const codigoNuevo = ultimoCodigo.split("Nuevo codigo: ")[1] || "";
      if (codigoNuevo) mensajeFinal += ` -> Nuevo codigo: ${codigoNuevo}`;
    }

    mostrarNotificacion(mensajeFinal, "success");
  }

  if (transferenciasFallidas > 0) {
    mostrarNotificacion(
      `${transferenciasFallidas} transferencias fallaron`,
      "error",
    );
  }
}

/* =========================
   TRANSFERENCIA AUTOMÁTICA (2 HORAS)
========================= */
function claveTemporizadorTransferencia() {
  const idUsuario = localStorage.getItem("id_usuario") || "anonimo";
  return `${CLAVE_TEMPORIZADOR_TRANSFERENCIA}_${idUsuario}`;
}

function programarNuevaHoraTransferencia() {
  const limite = Date.now() + TIEMPO_TRANSFERENCIA_AUTOMATICA_MS;
  localStorage.setItem(claveTemporizadorTransferencia(), String(limite));
  return limite;
}

function iniciarTemporizadorTransferencia(reiniciar = false) {
  detenerTemporizadorTransferencia();

  const ahora = Date.now();
  const clave = claveTemporizadorTransferencia();
  let limite = Number(localStorage.getItem(clave));

  // Sin vencimiento válido o con reinicio explícito: nueva hora.
  if (reiniciar || !Number.isFinite(limite) || limite <= 0) {
    limite = programarNuevaHoraTransferencia();
  }

  segundosRestantesTransferencia = Math.max(
    0,
    Math.ceil((limite - ahora) / 1000),
  );

  // Si la hora venció mientras la página estaba cerrada, se empieza una
  // nueva en lugar de transferir sin que el usuario lo vea.
  if (segundosRestantesTransferencia <= 0) {
    limite = programarNuevaHoraTransferencia();
    segundosRestantesTransferencia = TIEMPO_TRANSFERENCIA_AUTOMATICA_MS / 1000;
  }

  actualizarTemporizadorTransferencia();

  temporizadorTransferencia = setInterval(() => {
    // Se calcula contra la hora límite (no acumulando) para que el
    // navegador no se desfase si la pestaña queda en segundo plano.
    segundosRestantesTransferencia = Math.max(
      0,
      Math.ceil((limite - Date.now()) / 1000),
    );
    actualizarTemporizadorTransferencia();

    if (segundosRestantesTransferencia <= 0) {
      detenerTemporizadorTransferencia();
      ejecutarTransferenciaAutomatica();
    }
  }, 1000);
}

function detenerTemporizadorTransferencia() {
  if (temporizadorTransferencia) {
    clearInterval(temporizadorTransferencia);
    temporizadorTransferencia = null;
  }
}

function actualizarTemporizadorTransferencia() {
  const contador = document.getElementById("autoTransferCountdown");
  if (!contador) return;

  const total = Math.max(0, segundosRestantesTransferencia);
  const horas = String(Math.floor(total / 3600)).padStart(2, "0");
  const minutos = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const segundos = String(total % 60).padStart(2, "0");

  contador.textContent = `${horas}:${minutos}:${segundos}`;
}

function mostrarErrorTransferenciaAutomatica(mensaje) {
  const titulo = document.getElementById("tituloModalErrorStock");
  const texto = document.getElementById("mensajeErrorStock");
  const modal = document.getElementById("modalErrorStock");

  if (titulo) titulo.textContent = "Transferencia automática";
  if (texto) texto.textContent = mensaje;

  if (modal) {
    modal.style.display = "flex";
    return;
  }

  mostrarNotificacion(mensaje, "error");
}

async function ejecutarTransferenciaAutomatica() {
  if (transferenciaEnProceso) {
    iniciarTemporizadorTransferencia(true);
    return;
  }

  const filas = document.querySelectorAll("#tablaProductos tbody tr");

  if (filas.length === 0) {
    mostrarErrorTransferenciaAutomatica(
      "No hay productos ni registros para realizar la transferencia automática. Escanee o agregue al menos un producto antes de que se cumpla la hora.",
    );
    iniciarTemporizadorTransferencia(true);
    return;
  }

  mostrarNotificacion(
    `Tiempo cumplido. Ejecutando transferencia automática de ${filas.length} producto(s)...`,
    "info",
  );

  try {
    await transferirProductos();
  } catch (error) {
    console.error("Error en la transferencia automática:", error);
    mostrarNotificacion(
      `La transferencia automática falló: ${error.message}`,
      "error",
    );
  } finally {
    iniciarTemporizadorTransferencia(true);
  }
}

function limpiarLista() {
  productos = {};
  totalUnidades = 0;

  const tbody = document
    .getElementById("tablaProductos")
    .getElementsByTagName("tbody")[0];
  tbody.innerHTML = "";

  actualizarEstadisticas();

  localStorage.removeItem("productos_transferencia");
  localStorage.removeItem("total_unidades_transferencia");
  localStorage.removeItem("bodega_destino_id");
  localStorage.removeItem("bodegas_destino");

  document.getElementById("id_bodega").value = "";

  mostrarNotificacion("Lista limpiada", "info");
}

/* =========================
   UTILIDADES
========================= */
// La transferencia cuenta medias unidades (0.5 = una lengua de zapato;
// dos lenguas = 1 par). Se normaliza siempre a 1 decimal.
function normalizarCantidad(valor) {
  const n = Number(valor);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 10) / 10;
}

function formatearCantidad(valor) {
  const n = normalizarCantidad(valor);
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function formatearFechaCompleta() {
  const fecha = new Date();
  return fecha.toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function actualizarFecha() {
  const ahora = new Date();
  document.getElementById("currentDate").textContent = ahora.toLocaleDateString(
    "es-ES",
    {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    },
  );
  document.getElementById("lastUpdate").textContent = ahora.toLocaleTimeString(
    "es-ES",
    {
      hour: "2-digit",
      minute: "2-digit",
    },
  );
}

function mostrarNotificacion(mensaje, tipo = "info") {
  toast(mensaje, tipo);
}

/* =========================
   CONFIGURACIÓN DE EVENTOS
========================= */
function configurarEventos() {
  const selectBodega = document.getElementById("id_bodega");

  if (selectBodega) {
    selectBodega.addEventListener("change", function () {
      const idBodega = this.value;

      let bodegasGuardadas =
        JSON.parse(localStorage.getItem("bodegas_destino")) || [];

      if (!bodegasGuardadas.includes(idBodega)) {
        bodegasGuardadas.push(idBodega);
      }

      localStorage.setItem("bodegas_destino", JSON.stringify(bodegasGuardadas));
    });
  }

  document.getElementById("esDevolucion").addEventListener("change", () => {
    pintarFlujo();
    if (esDevolucion()) document.getElementById("motivoDevolucion").focus();
  });

  // Select de bodega destino
  document.getElementById("id_bodega").addEventListener("change", (e) => {
    localStorage.setItem("bodega_destino_id", e.target.value);
    gestionarCampoCaracteristicas();
  });

  // Botón de transferencia
  document
    .getElementById("mover-productos")
    .addEventListener("click", transferirProductos);

  // Botón de limpiar lista
  document
    .getElementById("limpiar-lista")
    .addEventListener("click", limpiarLista);

  // Botón de agregar manual
  document.getElementById("agregar-manual").addEventListener("click", async () => {
    const codigo = await trostPedir("Ingrese el código del producto:", {
      titulo: "Agregar producto",
      placeholder: "Código o referencia",
      textoConfirmar: "Agregar",
    });

    if (codigo && codigo.trim()) {
      agregarProducto(codigo.trim());
    }
  });

  // Botón de escanear (placeholder)
  document.getElementById("scanBtn").addEventListener("click", () => {
    mostrarNotificacion("Función de escaneo disponible próximamente", "info");
  });

  // Delegación de eventos para la tabla
  document.getElementById("tablaProductos").addEventListener("click", async (e) => {
    const target = e.target;
    const codigo = target.closest("[data-codigo]")?.dataset.codigo;

    if (!codigo) return;

    // Botón eliminar
    if (target.closest(".btn-delete")) {
      const confirmado = await trostConfirmar("¿Está seguro de eliminar este producto?", {
        titulo: "Eliminar producto",
        textoConfirmar: "Eliminar",
        peligro: true,
      });

      if (confirmado) {
        eliminarProducto(codigo);
      }
    }

    // Botón editar
    if (target.closest(".btn-edit")) {
      editarProducto(codigo);
    }

    // Botones de cantidad
    if (target.closest(".qty-btn")) {
      const btn = target.closest(".qty-btn");
      if (btn.classList.contains("minus")) {
        modificarCantidad(codigo, -0.5);
      } else if (btn.classList.contains("plus")) {
        modificarCantidad(codigo, 0.5);
      }
    }
  });

  // Cerrar modal de error
  document
    .getElementById("cerrarModalErrorStock")
    .addEventListener("click", () => {
      document.getElementById("modalErrorStock").style.display = "none";
    });

  // Redirecciones del navbar
  const sesionBtn = document.getElementById("sesion");
  if (sesionBtn) {
    sesionBtn.addEventListener("click", () => {
      window.location.href = "/sesion";
    });
  }

  document.getElementById("transferencia")?.addEventListener("click", () => {
    window.location.href = "/supervisor";
  });
}

function modificarCantidad(codigo, cambio) {
  if (!productos[codigo]) return;

  const nuevaCantidad = normalizarCantidad(productos[codigo].cantidad + cambio);
  if (nuevaCantidad <= 0) {
    eliminarProducto(codigo);
    return;
  }

  productos[codigo].cantidad = nuevaCantidad;
  totalUnidades = normalizarCantidad(totalUnidades + cambio);
  actualizarFilaProducto(codigo, productos[codigo]);
  actualizarEstadisticas();
  guardarListaEnLocalStorage();
}

async function editarProducto(codigo) {
  const producto = productos[codigo];
  if (!producto) return;

  const nuevaCantidad = await trostPedir("Ingrese la nueva cantidad:", {
    titulo: "Editar cantidad",
    input: String(producto.cantidad),
    placeholder: "Cantidad",
    textoConfirmar: "Actualizar",
  });

  const cantidadNormalizada = normalizarCantidad(nuevaCantidad);
  if (nuevaCantidad && !isNaN(nuevaCantidad) && cantidadNormalizada > 0) {
    const cambio = cantidadNormalizada - producto.cantidad;
    productos[codigo].cantidad = cantidadNormalizada;
    totalUnidades = normalizarCantidad(totalUnidades + cambio);
    actualizarFilaProducto(codigo, productos[codigo]);
    actualizarEstadisticas();
    guardarListaEnLocalStorage();
    mostrarNotificacion("Cantidad actualizada", "success");
  }
}

function obtenerTallaDesdeCodigo(codigo) {
  if (!codigo || codigo.length < 2) return "";
  return codigo.slice(-2);
}

function restaurarBodegasUsadas() {
  const bodegas = JSON.parse(localStorage.getItem("bodegas_destino"));

  if (!bodegas || bodegas.length === 0) return;

  const select = document.getElementById("id_bodega");

  const ultimaBodega = bodegas[bodegas.length - 1];

  select.value = ultimaBodega;
}
