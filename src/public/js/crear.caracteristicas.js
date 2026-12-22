/* Gian ADSO */


// ===== ESTADO DE SESIÓN =====// ===== VARIABLES GLOBALES =====
let caracteristicaEditando = null;
let caracteristicasData = [];

// ===== CREAR =====
document
  .getElementById("caracteristicaForm")
  .addEventListener("submit", async (e) => {
    e.preventDefault();

    if (!UIForm.validar("caracteristicaForm")) return;
    const valor = document.getElementById("valorCaracteristica").value.trim();

    await UIForm.enviando(e.target.querySelector('button[type="submit"]'), async () => {
    try {
    const data = await apiFetch("/caracter/crear", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ valor }),
    });

    if (data.error) {
      showToast(data.error, "error");
      return;
    }

      document.getElementById("valorCaracteristica").value = "";
      showToast("Característica " + valor.toUpperCase() + " creada correctamente", "success");
      cargarCaracteristicas();
    } catch (err) {
      console.error(err);
      // Por ejemplo "Ya existe una característica con ese valor": va junto al campo.
      if (!UIForm.errorServidor(err.message, { "valor": "valorCaracteristica", "característica": "valorCaracteristica" })) {
        showToast("Error al crear característica: " + err.message, "error");
      }
    }
    });
  });

// ===== LISTAR =====
async function cargarCaracteristicas() {
  try {
    const data = await apiFetch("/caracter/listar");

    caracteristicasData = data.body || [];
    renderTabla(caracteristicasData);
  } catch (err) {
    console.error("Error al cargar características:", err);
  }
}

function renderTabla(lista) {
  const tbody = document.getElementById("caracteristicasTableBody");
  const filtro = document
    .getElementById("caracteristicaSearch")
    ?.value.toLowerCase();

  const filtradas = filtro
    ? lista.filter((c) => c.valor.toLowerCase().includes(filtro))
    : lista;

  tbody.innerHTML = filtradas
    .map(
      (c) => `
        <tr>
          <td>${c.id}</td>
          <td><strong>${escapeHtml(c.valor)}</strong></td>
          <td>
            <span class="status-badge ${
              c.estado === "ACTIVA" ? "status-active" : "status-inactive"
            }">
              ${c.estado}
            </span>
          </td>
          <td>
            <div class="action-buttons">
              <button class="action-btn edit" onclick="editarCaracteristica(${c.id})" title="Editar">
                <i class="fas fa-edit"></i>
              </button>
              <button class="action-btn delete" onclick="eliminarCaracteristica(${c.id})" title="Eliminar">
                <i class="fas fa-trash"></i>
              </button>
            </div>
          </td>
        </tr>
      `,
    )
    .join("");

  if (filtradas.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="4" style="text-align: center; color: var(--text-tertiary); padding: 2rem;">
          No hay características
        </td>
      </tr>
    `;
  }
}

// ===== BUSCAR =====
document
  .getElementById("caracteristicaSearch")
  .addEventListener("input", () => {
    renderTabla(caracteristicasData);
  });

// ===== EDITAR =====
function editarCaracteristica(id) {
  const caracteristica = caracteristicasData.find((c) => c.id === id);
  if (!caracteristica) return;

  caracteristicaEditando = caracteristica;
  document.getElementById("editarValor").value = caracteristica.valor;
  document.getElementById("editarEstado").value = caracteristica.estado;
  UIForm.limpiar("formEditarCaracteristica");
  document.getElementById("modalEditar").style.display = "flex";
  document.getElementById("editarValor").focus();
}

async function guardarEdicion() {
  if (!caracteristicaEditando) return;

  if (!UIForm.validar("formEditarCaracteristica")) return;
  const valor = document.getElementById("editarValor").value.trim();
  const estado = document.getElementById("editarEstado").value;

  await UIForm.enviando("btnGuardarEdicion", async () => {
  try {
    const data = await apiFetch("/caracter/modificar", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: caracteristicaEditando.id,
        valor,
        estado,
      }),
    });
    
    if (data.error) {
      showToast(data.error, "error");
      return;
    }

    cerrarModal();
    showToast("Característica " + valor.toUpperCase() + " modificada correctamente", "success");
    cargarCaracteristicas();
  } catch (err) {
    console.error(err);
    if (!UIForm.errorServidor(err.message, { "valor": "editarValor", "característica": "editarValor" })) {
      showToast("Error al modificar característica: " + err.message, "error");
    }
  }
  });
}

function cerrarModal() {
  caracteristicaEditando = null;
  document.getElementById("modalEditar").style.display = "none";
}

// ===== ELIMINAR =====
async function eliminarCaracteristica(id) {
  const confirmado = await trostConfirmar("¿Está seguro de eliminar esta característica?", {
    titulo: "Eliminar característica",
    textoConfirmar: "Eliminar",
    peligro: true,
  });

  if (!confirmado) return;

  try {
    const data = await apiFetch("/caracter/eliminar", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });

    if (data.error) {
      showToast(data.error, "error");
      return;
    }

    showToast("Característica eliminada correctamente", "success");
    cargarCaracteristicas();
  } catch (err) {
    console.error(err);
    showToast("Error al eliminar característica", "error");
  }
}

// ===== TOAST =====

// ===== INICIALIZACIÓN =====
document.addEventListener("DOMContentLoaded", () => {
  verificarTokenAlCargar();
  cargarCaracteristicas();
});