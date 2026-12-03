/* Gian Carlos ADSO */
let productos = [];

// Referencias
const responsableInput = document.getElementById('responsableInput');
const cajaInput = document.getElementById('cajaInput');
const codigoInput = document.getElementById('codigo_producto');
const botonExportar = document.getElementById('mover-productos');
const tablaProductos = document.getElementById('tablaProductos');
const totalProductos = document.getElementById('totalProductos');
const emptyState = document.getElementById('empty-state');
const CLAVE_SEGURIDAD = "1234";

document.addEventListener('DOMContentLoaded', () => {
  cargarProductos();
  actualizarContador();
  codigoInput.focus();
});

// Escaneo automático
codigoInput.addEventListener('input', () => {
  // Solo números
  codigoInput.value = codigoInput.value.replace(/\D/g, '');

  const length = codigoInput.value.trim().length;

  if (length >= 13 && length <= 14) {
    agregarProducto();
  }
});


botonExportar.addEventListener('click', exportarAExcel);

// =========================
function agregarProducto() {

  if (!responsableInput.value.trim() || !cajaInput.value.trim())
    return mostrarAlerta('Responsable y Caja son obligatorios', 'error');

  const codigo = codigoInput.value.trim();

  if (codigo.length < 13 || codigo.length > 14) {
    return mostrarAlerta('El código debe tener entre 13 y 14 dígitos', 'error');
  }

  const responsable = responsableInput.value.trim();
  const caja = cajaInput.value.trim();

  // Obtener talla de los últimos 2 dígitos
  const talla = parseInt(codigo.slice(-2), 10);

  // Validar talla
  if (talla < 28 || talla > 48) {
    codigoInput.value = '';
    codigoInput.focus();
    return mostrarAlerta(
      `La talla ${talla} no es válida. Solo se permiten tallas entre 28 y 48.`,
      'error'
    );
  }

  let existente = productos.find(p =>
    p.responsable === responsable &&
    p.caja === caja &&
    p.codigo === codigo
  );

  if (existente) {
    existente.cantidad++;
    moverFilaInicio(existente.id);
    actualizarFila(existente);
  } else {
    const nuevo = {
      id: Date.now(),
      responsable,
      caja,
      codigo,
      talla,
      cantidad: 1,
      fecha: new Date().toLocaleDateString('es-CO')
    };

    productos.unshift(nuevo);
    agregarFilaInicio(nuevo);
  }

  guardarProductos();
  actualizarContador();
  codigoInput.value = '';
  codigoInput.focus();
}

// =========================
function agregarFilaInicio(p) {
  emptyState.style.display = 'none';

  const tr = document.createElement('tr');
  tr.dataset.id = p.id;
  tr.className = 'fade-in';

  tr.innerHTML = `
    <td>${p.responsable}</td>
    <td>${p.caja}</td>
    <td>${p.codigo}</td>
    <td>${p.talla}</td>
    <td>${p.cantidad}</td>
    <td>
      <div class="action-buttons">
        <button class="btn-editar" onclick="editarProducto(${p.id})">
          <i class="fas fa-edit"></i>
        </button>
        <button class="btn-eliminar" onclick="eliminarProducto(${p.id})">
          <i class="fas fa-trash"></i>
        </button>
      </div>
    </td>
  `;

  tablaProductos.prepend(tr);
}

function moverFilaInicio(id) {
  const fila = document.querySelector(`tr[data-id="${id}"]`);
  if (fila) tablaProductos.prepend(fila);
}

function actualizarFila(p) {
  const fila = document.querySelector(`tr[data-id="${p.id}"]`);
  fila.querySelector('td:nth-child(5)').textContent = p.cantidad;
}

// =========================
function editarProducto(id) {
  const p = productos.find(x => x.id === id);
  const cant = prompt('Nueva cantidad:', p.cantidad);

  if (cant !== null && !isNaN(cant)) {
    p.cantidad = parseInt(cant);
    actualizarFila(p);
    guardarProductos();
    actualizarContador();
  }
}

function eliminarProducto(id) {
  // Solicitar la clave al usuario
  const password = prompt('Ingrese la clave de seguridad para eliminar este registro:');

  // Si el usuario cancela o la clave es incorrecta
  if (password === null) return; // Usuario canceló

  if (password !== CLAVE_SEGURIDAD) {
    return mostrarAlerta('Clave incorrecta. No se puede eliminar el registro.', 'error');
  }

  // Si la clave es correcta, proceder con la eliminación
  productos = productos.filter(p => p.id !== id);
  document.querySelector(`tr[data-id="${id}"]`)?.remove();

  guardarProductos();
  actualizarContador();

  if (productos.length === 0) {
    emptyState.style.display = '';
  }
  
  mostrarAlerta('Registro eliminado correctamente', 'success');
}

// =========================
function actualizarContador() {
  const total = productos.reduce((sum, p) => sum + p.cantidad, 0);
  totalProductos.textContent = total;
}

// =========================
function guardarProductos() {
  localStorage.setItem('inv_productos', JSON.stringify(productos));
}

function cargarProductos() {
  const data = localStorage.getItem('inv_productos');
  if (data) {
    productos = JSON.parse(data);
    productos.forEach(agregarFilaInicio);
  }
}

// =========================
async function exportarAExcel() {
  if (!productos.length)
    return mostrarAlerta('No hay datos para exportar', 'error');

  try {
    await exportarXlsx({
      filas: productos,
      hoja: 'Inventario',
      archivo: 'Inventario.xlsx',
    });
  } catch (error) {
    console.error(error);
    return mostrarAlerta(error.message, 'error');
  }

  productos = [];
  guardarProductos();
  tablaProductos.innerHTML = '';
  emptyState.style.display = '';
  actualizarContador();
}

// =========================
function mostrarAlerta(msg, tipo) {
  alert(msg);
}
