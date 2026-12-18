/* Gian Carlos ADSO */
// Menú compartido: abre y cierra el panel en celular y tablet, y cierra sesión.
(function () {
  "use strict";
  var menu = document.getElementById("menuPrincipal");
  if (!menu) return;
  var boton = document.querySelector(".ui-menu-boton");
  var fondo = document.querySelector(".ui-menu-fondo");
  // Mientras el panel está abierto, lo de atrás no recibe foco: el Tab queda dentro del menú.
  var detras = [document.querySelector(".ui-contenido"), document.querySelector(".ui-menu-barra")].filter(Boolean);
  function bloquearDetras(si) { detras.forEach(function (el) { el.inert = si; }); }

  function abrir() {
    menu.classList.add("abierto");
    fondo.hidden = false;
    boton.setAttribute("aria-expanded", "true");
    bloquearDetras(true);
    var primero = menu.querySelector(".ui-menu-enlace");
    if (primero) primero.focus();
  }
  function cerrar() {
    if (!menu.classList.contains("abierto")) return;
    menu.classList.remove("abierto");
    fondo.hidden = true;
    boton.setAttribute("aria-expanded", "false");
    bloquearDetras(false);
    boton.focus();
  }

  // Computador: el menú es fijo, pero el usuario puede ocultarlo y volver a mostrarlo.
  var layout = menu.closest(".ui-layout");
  var escritorio = window.matchMedia("(min-width: 1024px)");
  function guardar(oculto) { try { localStorage.setItem("ui_menu_oculto", oculto ? "1" : "0"); } catch (e) { /* sin almacenamiento */ } }
  function ocultarFijo() {
    layout.classList.add("ui-menu-oculto");
    guardar(true);
    boton.setAttribute("aria-expanded", "false");
    boton.focus();
  }
  function mostrarFijo() {
    layout.classList.remove("ui-menu-oculto");
    guardar(false);
    var primero = menu.querySelector(".ui-menu-enlace");
    if (primero) primero.focus();
  }
  var ocultar = menu.querySelector(".ui-menu-ocultar");
  if (ocultar && layout) ocultar.addEventListener("click", ocultarFijo);

  boton.addEventListener("click", function () {
    if (escritorio.matches && layout && layout.classList.contains("ui-menu-oculto")) return mostrarFijo();
    menu.classList.contains("abierto") ? cerrar() : abrir();
  });
  menu.querySelector(".ui-menu-cerrar").addEventListener("click", cerrar);
  fondo.addEventListener("click", cerrar);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") cerrar(); });
  menu.querySelectorAll(".ui-menu-enlace").forEach(function (a) { a.addEventListener("click", cerrar); });

  document.getElementById("menuCerrarSesion").addEventListener("click", function () {
    if (typeof window.cerrarSesionTrost === "function") {
      window.cerrarSesionTrost();
    } else {
      // Vistas que no cargan auth.js (ej. catálogo): sin esto el token seguía vivo.
      try { localStorage.removeItem("token"); } catch (e) { /* almacenamiento bloqueado */ }
      document.cookie = "token=; path=/; Max-Age=0; SameSite=Lax";
    }
    window.location.href = "/login";
  });
})();
