/* Gian ADSO */
export const login = (req, res) => {
    res.render("views.login.ejs");
}

export const inventario = (req, res) => {
    res.render("views.crear.usuario.ejs");
};

export const modificar = (req, res) => {
    res.render("views.modificar.usuarios.ejs");
}

export const modi_bodegas = (req, res) => {
    res.render("views.modificar.bodegas.ejs");
}

export const crear_bodegas = (req, res) => {
    res.render("views.crear.bodegas.ejs");
}

export const registrar = (req, res) => {
    res.render("views.reg.producto.ejs");
}

export const supervisor = (req, res) => {
    res.render("views.producto.ejs");
}


export const historial = (req, res) => {
    res.render("views.historial.ejs");
}

export const seguimiento = (req, res) => {
    res.render("views.seguimiento.ejs");
}

export const logistica = (req, res) => {
    res.render("views.logistica.ejs");
}

export const consumoTerminadaCompleto = (req, res) => {
    res.render("views.consumo.terminada.completo.ejs");
}


export const inventario_view = (req, res) => {
    res.render("views.inventario.ejs");
}


export const ajustar_inventario = (req, res) => {
    res.render("views.ajustar.inventario.ejs");
}


export const session = (req, res) => {
    res.render("views.sesion.ejs");
}

export const inventario_supervisor = (req, res) => {
    res.render("views.inventario.supervisor.ejs");
}

export const catalogo  = (req, res) => {
    res.render("views.catalogo.ejs");
}

export const caracteristicas  = (req, res) => {
    res.render("views.caracteristicas.ejs");
}

export const importacion  = (req, res) => {
    res.render("views.importar.ejs");
}

export const productos  = (req, res) => {
    res.render("views.productos.ejs");
}



// /inicial muestra Inventario Producción sin las zonas TERMINADA 1 a 4.
// La vista anterior sigue en "proyectos flash/views.inventario_inicial.ejs" por si se vuelve a ella.
export const inventario_inicial = (req, res) => {
    res.render("views.inventario.produccion.ejs", { modo: "inicial" });
}

export const packing_list = (req, res) => {
    res.render("./proyectos flash/views.packing.list.ejs");
}

export const entrega  = (req, res) => {
    res.render("./proyectos flash/views.entrega.ejs");
}

export const archivo_plano = (req, res) => {
    res.render("./proyectos flash/views.entrega.archivoplano.ejs");
}

// /materia muestra Inventario Producción en modo Materia Prima: datos del catálogo por código de barras y 3 decimales.
// La vista anterior sigue en "proyectos flash/views.inventario_materia_prima.ejs" por si se vuelve a ella.
export const materia  = (req, res) => {
    res.render("views.inventario.produccion.ejs", { modo: "materia" });
}


// export const producto_inyec = (req, res) => {
//     res.render("views.producto.inyec.ejs");
// }

export const inventario_produccion = (req, res) => {
    res.render("views.inventario.produccion.ejs");
}

export const validador_zonas = (req, res) => {
    res.render("views.validador.zonas.ejs");
}

// Notificaciones (campana del menú de administración).
export const alerta = (req, res) => {
    res.render("views.alerta.ejs");
}

// Abrir y cerrar inventarios, y reactivar zonas validadas.
export const admin_validador = (req, res) => {
    res.render("views.admin.validador.ejs");
}
