/* Gian Carlos ADSO */
/* ============================================================
 * SKU INFORMATIVO COMPARTIDO (inventario)
 *
 * Consulta la tabla MySQL `sku_productos` a traves de
 * POST /product/sku. El Excel ya no se usa en tiempo de ejecucion.
 *
 * Se carga desde partials/head.ejs, asi que esta disponible en
 * todas las vistas. Solo lo usan las dos vistas de inventario
 * (admin y supervisor/operarios); la pantalla de transferencia
 * tiene su propia logica por las bodegas en que muestra la columna.
 *
 * API publica: window.SKUHelper
 *   actualizarCeldas(tbody) -> consulta los codigos de las celdas
 *                              [data-sku-codigo] y las rellena.
 * ============================================================ */

(function () {
    "use strict";

    const SKU_NA = "NA";
    const DESC_NA = "N/A";
    const LOTE = 200;

    const cache = new Map();
    let generacion = 0;

    function normalizar(codigo) {
        return String(codigo || "").trim().toUpperCase();
    }

    function normalizarInfo(valor) {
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

    function obtener(codigo) {
        return cache.get(normalizar(codigo)) || { sku: SKU_NA, descripcion: DESC_NA };
    }

    function obtenerSku(codigo) {
        return obtener(codigo).sku;
    }

    async function consultar(codigos) {
        const lista = [...new Set(codigos.map(normalizar).filter(Boolean))];
        const faltantes = lista.filter((codigo) => !cache.has(codigo));

        for (let i = 0; i < faltantes.length; i += LOTE) {
            const lote = faltantes.slice(i, i + LOTE);

            try {
                const respuesta = await apiFetch("/product/sku", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ codigos: lote }),
                });

                const encontrados = respuesta?.skus || {};

                lote.forEach((codigo) => {
                    cache.set(codigo, normalizarInfo(encontrados[codigo]));
                });
            } catch (error) {
                // Si falla la consulta se muestra NA y no se guarda en cache,
                // para que se reintente en el siguiente render.
                console.error("No se pudo consultar el SKU:", error);
            }
        }

        return Object.fromEntries(lista.map((codigo) => [codigo, obtener(codigo)]));
    }

    async function actualizarCeldas(tbody) {
        if (!tbody) return;

        // Si se cambia de pagina mientras hay una consulta en vuelo, la
        // respuesta vieja no debe pintar celdas de la pagina anterior.
        const miGeneracion = ++generacion;
        const celdas = [...tbody.querySelectorAll("[data-sku-codigo]")];

        if (!celdas.length) return;

        await consultar(celdas.map((celda) => celda.dataset.skuCodigo));

        if (miGeneracion !== generacion || !tbody.isConnected) return;

        celdas.forEach((celda) => {
            if (!celda.isConnected) return;

            const info = obtener(celda.dataset.skuCodigo);
            celda.textContent = info.sku;
            celda.title = info.sku === SKU_NA ? "Sin SKU registrado" : `SKU ${info.sku}`;
            celda.classList.toggle("badge-sku-na", info.sku === SKU_NA);
            celda.classList.toggle("badge-sku", info.sku !== SKU_NA);
        });
    }

    window.SKUHelper = {
        NA: SKU_NA,
        DESC_NA,
        obtener,
        obtenerSku,
        consultar,
        actualizarCeldas,
    };
})();
