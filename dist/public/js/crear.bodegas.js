/* Gian ADSO */
// Variables globales
let currentPage = 1;
const recordsPerPage = 5;
let allBodegas = [];
let todosUsuarios = [];
let permisosSeleccionados = [];

// Cargar información al iniciar
document.addEventListener('DOMContentLoaded', async () => {
    verificarTokenAlCargar();
    await cargarBodegas();
    await cargarUsuarios();
    setupEventListeners();
    
    // Cargar información del usuario actual
    const token = localStorage.getItem('token');
    if (token) {
        try {
            const payload = JSON.parse(atob(token.split('.')[1]));
            { const el = document.getElementById('currentUserName'); if (el) el.textContent = payload.nombre || 'Usuario'; }
            { const el = document.getElementById('currentUserRole'); if (el) el.textContent = payload.rol || 'Rol'; }
        } catch (error) {
            console.error('Error al parsear token:', error);
        }
    }
});

function setupEventListeners() {

    document.getElementById('bodegaForm').addEventListener('submit', function(e) {
        e.preventDefault();
        crearBodega();
    });

    const usuarioSelect = document.getElementById('usuarioSelect');

    if (usuarioSelect) {
        usuarioSelect.addEventListener('change', () => {
            cargarTablaPermisos();
        });
    }

    document.getElementById('bodegaSearch').addEventListener('input', filterBodegas);

    document.getElementById('prev-page').addEventListener('click', () => {
        if (currentPage > 1) {
            currentPage--;
            displayCurrentPage();
        }
    });

    document.getElementById('next-page').addEventListener('click', () => {
        const totalPages = Math.ceil(allBodegas.length / recordsPerPage);
        if (currentPage < totalPages) {
            currentPage++;
            displayCurrentPage();
        }
    });


}


async function crearBodega() {
    if (!UIForm.validar('bodegaForm')) return;
    await UIForm.enviando(document.querySelector('#bodegaForm button[type="submit"]'), guardarBodegaNueva, 'Creando…');
}

async function guardarBodegaNueva() {
    try {
        const token = localStorage.getItem('token');
        if (!token) {
            throw new Error('No hay sesión activa. Por favor, inicia sesión.');
        }

        // Obtener valores
        const nombre = document.getElementById('nombreBodega').value.trim();
        const capacidad = parseFloat(document.getElementById('capacidadBodega').value);

        // Validaciones
        if (!nombre || nombre.length < 3) {
            throw new Error('El nombre debe tener al menos 3 caracteres');
        }

        if (isNaN(capacidad)) {
            throw new Error('La capacidad debe ser un número');
        }

        if (capacidad <= 0) {
            throw new Error('La capacidad debe ser mayor a 0');
        }

        const bodegaData = {
            nombre,
            capacidad,
            estado: 'ACTIVA'
        };


    const responseData = await apiFetch('/bode/crear', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(bodegaData)
    });

        if (!responseData.success) {
            throw new Error(responseData.message || 'Error al crear bodega');
        }

        // Éxito - mostrar feedback y limpiar formulario
        showToast('Bodega creada correctamente: ' + nombre + '.', 'success');
        
        // Limpiar formulario
        document.getElementById('nombreBodega').value = '';
        document.getElementById('capacidadBodega').value = '';
        
        // Recargar lista de bodegas
        await cargarBodegas();
        
    } catch (error) {
        console.error('Error al crear bodega:', error);
        
        if (!UIForm.errorServidor(error.message, { 'nombre': 'nombreBodega', 'capacidad': 'capacidadBodega' })) {
            showToast(error.message, 'error');
        }
    }
}

async function cargarBodegas() {
    const token = localStorage.getItem('token');
    if (!token) {
        window.location.href = '/';
        return;
    }

    try {
        const result = await apiFetch('/bode/mostrar', {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json'
            }
        });

        // Validación mejorada de la respuesta
        if (!result.success || !Array.isArray(result.data)) {
            console.error('Formato de respuesta inesperado:', result);
            throw new Error('Formato de datos incorrecto del servidor');
        }

        allBodegas = result.data;
        displayCurrentPage();

    } catch (error) {
        console.error('Error al cargar bodegas:', error);
        showToast(`Error al cargar bodegas: ${error.message}`, 'error');
    }
}

function filterBodegas() {
    const searchTerm = document.getElementById('bodegaSearch').value.toLowerCase();
    if (!searchTerm) {
        displayCurrentPage();
        return;
    }
    
    const filteredBodegas = allBodegas.filter(bodega => 
        bodega.nombre.toLowerCase().includes(searchTerm) ||
        bodega.capacidad.toString().includes(searchTerm) ||
        (bodega.estado && bodega.estado.toLowerCase().includes(searchTerm))
    );
    
    actualizarTablaBodegas(filteredBodegas);
}

function displayCurrentPage() {
    const startIndex = (currentPage - 1) * recordsPerPage;
    const endIndex = startIndex + recordsPerPage;
    const bodegasToDisplay = allBodegas.slice(startIndex, endIndex);
    
    actualizarTablaBodegas(bodegasToDisplay);
    updatePageInfo();
    updatePaginationControls();
}

function updatePageInfo() {
    const totalPages = Math.ceil(allBodegas.length / recordsPerPage);
    const startItem = (currentPage - 1) * recordsPerPage + 1;
    const endItem = Math.min(currentPage * recordsPerPage, allBodegas.length);
    
    document.getElementById('page-info').textContent = 
        `Mostrando ${startItem}-${endItem} de ${allBodegas.length} bodegas`;
}

function updatePaginationControls() {
    const totalPages = Math.ceil(allBodegas.length / recordsPerPage);
    const prevButton = document.getElementById('prev-page');
    const nextButton = document.getElementById('next-page');
    
    prevButton.disabled = currentPage <= 1;
    nextButton.disabled = currentPage >= totalPages || totalPages === 0;
    
    // Actualizar números de página
    const pageNumbersContainer = document.getElementById('page-numbers');
    pageNumbersContainer.innerHTML = '';
    
    for (let i = 1; i <= totalPages; i++) {
        const pageNumber = document.createElement('div');
        pageNumber.className = `page-number ${i === currentPage ? 'active' : ''}`;
        pageNumber.textContent = i;
        pageNumber.addEventListener('click', () => {
            currentPage = i;
            displayCurrentPage();
        });
        pageNumbersContainer.appendChild(pageNumber);
    }
}

function actualizarTablaBodegas(bodegas) {
    const tbody = document.getElementById('bodegasTableBody');
    tbody.innerHTML = '';

    if (!bodegas || !Array.isArray(bodegas)) {
        console.error('Bodegas no es un array válido:', bodegas);
        return;
    }

    bodegas.forEach(bodega => {
        const row = document.createElement('tr');
        
        row.innerHTML = `
            <td>${escapeHtml(bodega.nombre || "N/A")}</td>
            <td>${escapeHtml(bodega.capacidad ?? "N/A")}</td> <!-- Cambiado: eliminado "m²" -->
            <td>
                <span class="status-badge ${bodega.estado === 'ACTIVA' ? 'status-active' : 'status-inactive'}">
                    ${bodega.estado || 'N/A'}
                </span>
            </td>
            <td>
                <div class="action-buttons">
                    <button class="action-btn edit" data-id="${bodega.id_bodega}">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button class="action-btn delete" data-id="${bodega.id_bodega}">
                        <i class="fas fa-trash-alt"></i>
                    </button>
                </div>
            </td>
        `;
        
        tbody.appendChild(row);
    });

    // Asignar eventos a los botones
    document.querySelectorAll('.action-btn.delete').forEach(btn => {
        btn.addEventListener('click', eliminarBodega);
    });
    
    document.querySelectorAll('.action-btn.edit').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const idBodega = e.currentTarget.getAttribute('data-id');
            window.location.href = `/modi_bodegas?id=${encodeURIComponent(idBodega)}`;
        });
    });
}

async function eliminarBodega(event) {
    const idBodega = event.currentTarget.getAttribute('data-id');
    const token = localStorage.getItem('token');

    if (!token) {
        showToast('No hay sesión activa. Por favor, inicia sesión.', 'error');
        window.location.href = '/';
        return;
    }

    const confirmado = await trostConfirmar(
        '¿Estás seguro de que quieres eliminar esta bodega?',
        { titulo: 'Eliminar bodega', textoConfirmar: 'Eliminar', peligro: true }
    );

    if (!confirmado) {
        return;
    }

    try {
        // apiFetch lanza si el servidor responde error: si llega aquí, se eliminó.
        await apiFetch('/bode/eliminar', {
            method: 'DELETE',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ id_bodega: idBodega })
        });

        showToast('Bodega eliminada correctamente', 'success');
        await cargarBodegas();
    } catch (error) {
        console.error('Error al eliminar bodega:', error);
        showToast(`Error: ${error.message}`, 'error');
    }
}



async function cargarUsuarios() {

    const token = localStorage.getItem('token');

    try {
        const data = await apiFetch('/user/mostrar');

        if (Array.isArray(data)) {

            todosUsuarios = data;

        } else if (Array.isArray(data.data)) {

            todosUsuarios = data.data;

        } else if (Array.isArray(data.body)) {

            todosUsuarios = data.body;

        } else {

            throw new Error("Formato de usuarios inválido");

        }

        const select = document.getElementById('usuarioSelect');

        select.innerHTML = '<option value="">Seleccione un usuario</option>';

        todosUsuarios.forEach(usuario => {

            const option = document.createElement('option');

            option.value = usuario.id_usuario;
            option.textContent = usuario.nombre;

            select.appendChild(option);

        });

    } catch (error) {

        console.error('Error cargando usuarios', error);

    }

}

// ---------- Permisos de bodegas ----------
// Permisos guardados del usuario escogido (ids como texto). null: sin usuario,
// cargando o falló la consulta; así no se puede guardar sobre datos que no se ven.
let permisosActuales = null;
let consultaPermisos = 0;

function cargarTablaPermisos() {
    const tbody = document.getElementById('tablaPermisosBodegas');
    tbody.innerHTML = '';

    allBodegas.forEach(bodega => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td></td>
            <td>
                <label class="permiso-casilla">
                    <input type="checkbox" class="permisoBodega">
                    <span class="permiso-estado"></span>
                </label>
            </td>
        `;
        row.cells[0].textContent = bodega.nombre;
        const casilla = row.querySelector('.permisoBodega');
        casilla.value = bodega.id_bodega;
        casilla.setAttribute('aria-label', `Permiso en ${bodega.nombre}`);
        tbody.appendChild(row);
    });

    return cargarPermisosUsuario();
}

/** Marca las bodegas que ya tiene el usuario escogido. */
async function cargarPermisosUsuario() {
    const turno = ++consultaPermisos;
    const idUsuario = document.getElementById('usuarioSelect').value;
    permisosActuales = null;
    pintarPermisos(idUsuario ? 'Cargando permisos…' : 'Escoge un usuario para ver sus permisos.');
    if (!idUsuario) return;

    try {
        const respuesta = await apiFetch(`/bode/bodegas-usuario/${encodeURIComponent(idUsuario)}`);
        if (turno !== consultaPermisos) return; // ya se escogió otro usuario
        permisosActuales = new Set(respuesta.data.map(b => String(b.id_bodega)));
        const n = permisosActuales.size;
        pintarPermisos(n === 0 ? 'Este usuario no tiene permisos en ninguna bodega.'
            : `Este usuario tiene permiso en ${n} ${n === 1 ? 'bodega' : 'bodegas'}.`);
    } catch (error) {
        if (turno !== consultaPermisos) return;
        console.error('Error al consultar permisos:', error);
        pintarPermisos('No se pudieron consultar los permisos. Vuelve a escoger el usuario.');
        showToast(`Error: ${error.message}`, 'error');
    }
}

function pintarPermisos(resumen) {
    document.getElementById('permisosResumen').textContent = resumen;
    document.getElementById('btnGuardarPermisos').disabled = !permisosActuales;
    document.querySelectorAll('.permisoBodega').forEach(casilla => {
        casilla.disabled = !permisosActuales;
        casilla.checked = Boolean(permisosActuales && permisosActuales.has(casilla.value));
        pintarEstadoPermiso(casilla);
    });
}

// Texto junto a la casilla: lo guardado y lo que cambiará al guardar.
function pintarEstadoPermiso(casilla) {
    const estado = casilla.closest('tr').querySelector('.permiso-estado');
    const tenia = Boolean(permisosActuales && permisosActuales.has(casilla.value));
    const cambia = Boolean(permisosActuales) && tenia !== casilla.checked;
    estado.className = 'permiso-estado' + (cambia ? ' cambia' : tenia ? ' tiene' : '');
    estado.textContent = !permisosActuales ? '' : cambia ? (casilla.checked ? 'Se agregará' : 'Se quitará')
        : tenia ? 'Con permiso' : 'Sin permiso';
}

async function guardarPermisosBodega() {
    const selectUsuario = document.getElementById('usuarioSelect');
    const idUsuario = selectUsuario.value;
    if (!idUsuario) {
        showToast('Seleccione un usuario', 'error');
        return;
    }
    if (!permisosActuales) return;

    const casillas = [...document.querySelectorAll('.permisoBodega')];
    const agregar = casillas.filter(c => c.checked && !permisosActuales.has(c.value));
    const quitar = casillas.filter(c => !c.checked && permisosActuales.has(c.value));
    if (!agregar.length && !quitar.length) {
        showToast('No hay cambios para guardar.', 'info');
        return;
    }

    const nombreUsuario = selectUsuario.selectedOptions[0].textContent;
    if (quitar.length) {
        const nombres = quitar.map(c => c.closest('tr').cells[0].textContent).join(', ');
        const confirmado = await trostConfirmar(
            `¿Quitar a ${nombreUsuario} el permiso en: ${nombres}?`,
            { titulo: 'Quitar permisos', textoConfirmar: 'Quitar', peligro: true }
        );
        if (!confirmado) return;
    }

    await UIForm.enviando('btnGuardarPermisos', async () => {
        selectUsuario.disabled = true;
        const enviar = (ruta, metodo, datos) => apiFetch(ruta, {
            method: metodo,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id_usuario: idUsuario, ...datos })
        });
        try {
            if (agregar.length) await enviar('/bode/asignar', 'POST', { bodegas: agregar.map(c => c.value) });
            for (const c of quitar) await enviar('/bode/eliminar-permiso', 'DELETE', { id_bodega: c.value });
            showToast(`Permisos de ${nombreUsuario} guardados correctamente.`, 'success');
        } catch (error) {
            console.error('Error al guardar permisos:', error);
            showToast(`Error al guardar permisos: ${error.message}`, 'error');
        } finally {
            selectUsuario.disabled = false;
        }
    }, 'Guardando…');
    // Muestra lo que quedó guardado de verdad, también si algo falló.
    await cargarPermisosUsuario();
}

document.getElementById('tablaPermisosBodegas').addEventListener('change', (e) => {
    if (e.target.classList.contains('permisoBodega')) pintarEstadoPermiso(e.target);
});
