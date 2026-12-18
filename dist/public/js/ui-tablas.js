/* Gian Carlos ADSO */
// Tablas que en celular se ven como tarjetas: a cada celda le pone como etiqueta el título
// de su columna (data-label). Muchas tablas las pinta el JS de la vista después de cargar,
// así que también etiqueta las filas que llegan más tarde.
(function () {
  "use strict";
  function titulos(tabla) {
    return Array.prototype.map.call(tabla.querySelectorAll("thead th"), function (th) {
      return th.textContent.replace(/\s+/g, " ").trim();
    });
  }
  function etiquetar(tabla) {
    var t = titulos(tabla);
    if (!t.length) return;
    Array.prototype.forEach.call(tabla.querySelectorAll("tbody tr"), function (tr) {
      var col = 0;
      Array.prototype.forEach.call(tr.children, function (td) {
        var span = td.colSpan || 1;
        if (span > 1) td.setAttribute("data-completa", "");
        else if (t[col] && !td.hasAttribute("data-label")) td.setAttribute("data-label", t[col]);
        col += span;
      });
    });
  }
  function iniciar() {
    Array.prototype.forEach.call(document.querySelectorAll("table.ui-tarjetas"), function (tabla) {
      etiquetar(tabla);
      new MutationObserver(function () { etiquetar(tabla); }).observe(tabla, { childList: true, subtree: true });
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
