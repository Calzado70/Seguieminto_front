/* Gian ADSO */
// ===============================
// VARIABLES GLOBALES
// ===============================
let usuarioActual = {};

// ===============================
// VERIFICAR TOKEN
// ===============================
// ===============================
// OBTENER DATOS DESDE URL
// ===============================
function cargarDatosUsuario() {
    const params = new URLSearchParams(window.location.search);

    const id = params.get('id');
    const nombre = params.get('nombre');

    if (!id) {
        showToast('ID de usuario no encontrado', 'error');
        window.location.href = '/usuario';
        return;
    }

    usuarioActual.id_usuario = id;

    document.getElementById('nombre').value = nombre || '';
}

// Bodega actual del usuario: se deja seleccionada para no cambiarla sin querer.
async function seleccionarBodegaActual() {
    try {
        const data = await apiFetch('/user/mostrar');
        const usuario = (data.body || []).find(u => String(u.id_usuario) === String(usuarioActual.id_usuario));
        if (!usuario) {
            showToast('El usuario ya no existe.', 'error');
            setTimeout(() => { window.location.href = '/usuario'; }, 1500);
            return;
        }
        document.getElementById('nombre').value = usuario.nombre;
        const opcion = Array.from(document.getElementById('bodega').options)
            .find(o => o.textContent === usuario.nombre_bodega);
        if (opcion) opcion.selected = true;
    } catch (err) {
        console.error(err);
    }
}

// ===============================
// CARGAR BODEGAS
// ===============================
async function cargarBodegas() {
    try {
        const token = localStorage.getItem('token');

    const data = await apiFetch('/bode/mostrar');
    
    const select = document.getElementById('bodega');
        select.innerHTML = '<option value="">Seleccione bodega</option>';

        if (data.success && Array.isArray(data.data)) {
            data.data.forEach(b => {
                const option = document.createElement('option');
                option.value = b.id_bodega;
                option.textContent = b.nombre;
                select.appendChild(option);
            });
        }

    } catch (err) {
        console.error(err);
        showToast('Error cargando bodegas', 'error');
    }
}

// ===============================
// MODIFICAR USUARIO
// ===============================
async function modificarUsuario() {
    if (!UIForm.validar('userForm')) return;
    await UIForm.enviando('guardar', guardarCambiosUsuario);
}

async function guardarCambiosUsuario() {
    try {
        const usuarioData = {
            id_usuario: usuarioActual.id_usuario,
            id_bodega: parseInt(document.getElementById('bodega').value),
            nombre: document.getElementById('nombre').value,
            contrasena: document.getElementById('contrasena').value
        };

        if (!usuarioData.id_bodega) throw new Error('Seleccione una bodega');

        await apiFetch('/user/modificar', {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(usuarioData)
        });

        showToast('Usuario actualizado correctamente: ' + usuarioData.nombre + '.', 'success');

        setTimeout(() => {
            window.location.href = '/usuario';
        }, 1200);

    } catch (err) {
        if (!UIForm.errorServidor(err.message, { 'contraseña': 'contrasena', 'bodega': 'bodega' })) showToast(err.message, 'error');
    }
}

// ===============================
// UTILIDADES
// ===============================

function togglePassword() {
    const input = document.getElementById('contrasena');
    const icono = document.getElementById('toggle-icon');
    const mostrar = input.type === 'password';
    input.type = mostrar ? 'text' : 'password';
    icono.classList.toggle('fa-eye', !mostrar);
    icono.classList.toggle('fa-eye-slash', mostrar);
}

function cancelarEdicion() {
    window.location.href = '/usuario';
}

// ===============================
// INIT
// ===============================
document.addEventListener('DOMContentLoaded', () => {
    verificarTokenAlCargar();
    cargarDatosUsuario();
    cargarBodegas().then(seleccionarBodegaActual);

    document.getElementById('userForm').addEventListener('submit', (e) => { e.preventDefault(); modificarUsuario(); });
    document.getElementById('cancelar').addEventListener('click', cancelarEdicion);

});