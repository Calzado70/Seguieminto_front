/* Gian ADSO */
// Variables globales
let bodegaActual = {};

// Verificar token al cargar
// Cargar datos de la bodega
async function cargarDatosBodega() {
    const token = localStorage.getItem('token');
    const urlParams = new URLSearchParams(window.location.search);
    const idBodega = urlParams.get('id');

    if (!idBodega) {
        showToast('No se especificó bodega a modificar', 'error');
        setTimeout(() => window.location.href = '/crear_bodega', 1500);
        return;
    }

    try {
    const result = await apiFetch(`/bode/mostrar?id=${idBodega}`);

        if (!result.success || !result.data || result.data.length === 0) {
            throw new Error('Bodega no encontrada');
        }

        bodegaActual = result.data[0];
        document.getElementById('idBodega').value = bodegaActual.id_bodega;
        document.getElementById('nombre').value = bodegaActual.nombre || '';
        document.getElementById('capacidad').value = bodegaActual.capacidad || '';
        document.getElementById('estado').value = bodegaActual.estado || 'ACTIVA';

    } catch (error) {
        console.error('Error al cargar bodega:', error);
        showToast(`Error: ${error.message}`, 'error');
        setTimeout(() => window.location.href = '/crear_bodega', 1500);
    }
}

// Modificar bodega
async function modificarBodega() {
    if (!UIForm.validar('bodegaForm')) return;
    await UIForm.enviando('guardar', guardarCambiosBodega);
}

async function guardarCambiosBodega() {
    try {
        const token = localStorage.getItem('token');
        if (!token) throw new Error('No hay sesión activa');

        const idBodega = document.getElementById('idBodega').value;
        const nombre = document.getElementById('nombre').value.trim();
        const capacidad = parseFloat(document.getElementById('capacidad').value);
        const estado = document.getElementById('estado').value;

        // Validaciones
        if (!idBodega) throw new Error('ID de bodega no especificado');
        if (!nombre || nombre.length < 3) throw new Error('Nombre debe tener al menos 3 caracteres');
        if (isNaN(capacidad) || capacidad <= 0) throw new Error('Capacidad debe ser un número positivo');

        const bodegaData = {
            id_bodega: idBodega,
            nombre,
            capacidad,
            estado
        };


        await apiFetch('/bode/modificar', {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(bodegaData)
        });

        showToast('Bodega modificada correctamente: ' + nombre + '.', 'success');
        setTimeout(() => {
            window.location.href = '/crear_bodega';
        }, 1500);

    } catch (error) {
        console.error('Error en modificarBodega:', error);
        if (!UIForm.errorServidor(error.message, { 'nombre': 'nombre', 'capacidad': 'capacidad' })) {
            showToast(`Error: ${error.message}`, 'error');
        }
    }
}

// Función para mostrar notificaciones toast


// Cancelar y volver
function cancelarEdicion() {
    window.location.href = '/crear_bodega';
}

// Inicialización
document.addEventListener('DOMContentLoaded', () => {
    verificarTokenAlCargar();
    cargarDatosBodega();
    
    // Event listeners
    document.getElementById('bodegaForm').addEventListener('submit', (e) => { e.preventDefault(); modificarBodega(); });
    document.getElementById('cancelar').addEventListener('click', cancelarEdicion);
    
    
    
    
});