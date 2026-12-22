/* Gian Carlos ADSO */
/* ============================================================
 * formularios.js — Validación y envío de formularios (Fase 4)
 *
 * Lo cargan todas las vistas desde partials/head.ejs.
 *
 * - Marca con * la etiqueta de cada campo obligatorio.
 * - UIForm.validar(contenedor): revisa los campos y escribe el error
 *   debajo de cada uno, en español. Devuelve true si todo está bien.
 * - UIForm.error(campo, mensaje): error junto a un campo (por ejemplo,
 *   el que devuelve el servidor).
 * - UIForm.enviando(boton, fn): bloquea el botón mientras se guarda;
 *   un segundo clic o Enter no envía dos veces.
 * ============================================================ */
(function () {
  "use strict";

  var CAMPOS = "input, select, textarea";

  function elemento(x) { return typeof x === "string" ? document.getElementById(x) : x; }

  // El error va después del grupo que envuelve al campo (contraseña con ojo, icono, etc.).
  function ancla(campo) {
    var padre = campo.parentElement;
    if (padre && /password-input-container|password-container|input-wrapper|input-con-boton|search-box/.test(padre.className)) {
      return padre;
    }
    return campo;
  }

  function idError(campo) {
    if (!campo.id) campo.id = "campo-" + Math.random().toString(36).slice(2, 9);
    return campo.id + "-error";
  }

  function limpiarCampo(campo) {
    campo = elemento(campo);
    if (!campo) return;
    var p = document.getElementById(idError(campo));
    if (p) p.remove();
    campo.removeAttribute("aria-invalid");
    campo.classList.remove("ui-campo-invalido");
    var descrito = (campo.getAttribute("aria-describedby") || "").split(" ").filter(function (x) {
      return x && x !== idError(campo);
    });
    if (descrito.length) campo.setAttribute("aria-describedby", descrito.join(" "));
    else campo.removeAttribute("aria-describedby");
  }

  function error(campo, mensaje) {
    campo = elemento(campo);
    if (!campo) return;
    limpiarCampo(campo);
    var p = document.createElement("p");
    p.className = "ui-error-campo";
    p.id = idError(campo);
    p.setAttribute("role", "alert");
    p.textContent = mensaje;
    ancla(campo).insertAdjacentElement("afterend", p);
    campo.setAttribute("aria-invalid", "true");
    campo.classList.add("ui-campo-invalido");
    var descrito = (campo.getAttribute("aria-describedby") || "").split(" ").filter(Boolean);
    descrito.push(p.id);
    campo.setAttribute("aria-describedby", descrito.join(" "));
  }


  /** Mensaje en español para lo que el navegador ya sabe revisar. */
  function mensaje(campo) {
    var v = campo.validity;
    if (campo.dataset.error && (v.stepMismatch || v.patternMismatch || v.badInput)) return campo.dataset.error;
    if (v.valueMissing) {
      // Neutro: "Contraseña es obligatorio" no concuerda; el mensaje ya va debajo del campo.
      return campo.tagName === "SELECT" ? "Selecciona una opción." : "Este campo es obligatorio.";
    }
    if (v.typeMismatch && campo.type === "email") return "Escribe un correo válido, por ejemplo usuario@empresa.com.";
    if (v.badInput) return "Escribe un número válido.";
    if (v.tooShort) return "Debe tener al menos " + campo.minLength + " caracteres.";
    if (v.tooLong) return "Admite máximo " + campo.maxLength + " caracteres.";
    if (v.rangeUnderflow) return "El valor mínimo es " + campo.min + ".";
    if (v.rangeOverflow) return "El valor máximo es " + campo.max + ".";
    if (v.stepMismatch) return Number(campo.step || 1) === 1 ? "Usa un número entero, sin decimales." : "El valor no es válido.";
    if (v.patternMismatch) return campo.title || "El formato no es válido.";
    return campo.validationMessage || "Revisa este campo.";
  }

  function visible(campo) {
    return !campo.disabled && campo.type !== "hidden" && !campo.closest("[hidden]") && campo.getClientRects().length > 0;
  }

  // minlength no se revisa en valores puestos por código: se comprueba a mano.
  function corto(campo) {
    return campo.minLength > 0 && campo.value && campo.value.trim().length < campo.minLength;
  }

  /**
   * Revisa los campos del contenedor. `extra(campo)` puede devolver un mensaje
   * de error propio. Enfoca el primer campo con error.
   */
  function validar(contenedor, extra) {
    contenedor = elemento(contenedor);
    var primero = null;
    // Sirve con un formulario, con un bloque o con un solo campo.
    var lista = contenedor.matches(CAMPOS) ? [contenedor] : contenedor.querySelectorAll(CAMPOS);
    Array.prototype.forEach.call(lista, function (campo) {
      if (!visible(campo) || campo.readOnly && campo.tagName !== "SELECT") return;
      limpiarCampo(campo);
      // Solo espacios cuenta como vacío.
      if (campo.required && typeof campo.value === "string" && campo.tagName !== "SELECT" && !campo.value.trim()) {
        campo.value = "";
      }
      var texto = null;
      if (!campo.checkValidity()) texto = mensaje(campo);
      else if (corto(campo)) texto = "Debe tener al menos " + campo.minLength + " caracteres.";
      else if (extra) texto = extra(campo) || null;
      if (texto) {
        error(campo, texto);
        if (!primero) primero = campo;
      }
    });
    if (primero) {
      primero.focus();
      if (window.toast) window.toast("Revisa los campos marcados en rojo.", "warning");
    }
    return !primero;
  }

  function limpiar(contenedor) {
    contenedor = elemento(contenedor);
    Array.prototype.forEach.call(contenedor.querySelectorAll(CAMPOS), limpiarCampo);
  }

  /**
   * Muestra el error del servidor junto al campo al que se refiere.
   * `mapa`: { "palabra del mensaje": "idDelCampo" }. Si ninguno coincide,
   * devuelve false para que la vista lo muestre como aviso general.
   */
  function errorServidor(mensajeServidor, mapa) {
    var texto = String(mensajeServidor || "").toLowerCase();
    var clave = Object.keys(mapa || {}).find(function (k) { return texto.indexOf(k.toLowerCase()) !== -1; });
    if (!clave || !elemento(mapa[clave])) return false;
    error(mapa[clave], mensajeServidor);
    elemento(mapa[clave]).focus();
    return true;
  }

  /** Bloquea el botón mientras corre `fn`. Si ya está ocupado, no hace nada. */
  async function enviando(boton, fn, texto) {
    boton = elemento(boton);
    if (boton && boton.dataset.ocupado) return undefined;
    var original = boton ? boton.innerHTML : "";
    if (boton) {
      boton.dataset.ocupado = "1";
      boton.disabled = true;
      boton.setAttribute("aria-busy", "true");
      boton.innerHTML = '<i class="fas fa-spinner fa-spin" aria-hidden="true"></i> ' + (texto || "Guardando…");
    }
    try {
      return await fn();
    } finally {
      if (boton) {
        delete boton.dataset.ocupado;
        boton.disabled = false;
        boton.removeAttribute("aria-busy");
        boton.innerHTML = original;
      }
    }
  }

  /** Marca con * la etiqueta de los campos obligatorios. */
  function marcarObligatorios(raiz) {
    Array.prototype.forEach.call((raiz || document).querySelectorAll("[required]"), function (campo) {
      var label = campo.id && document.querySelector('label[for="' + campo.id + '"]');
      if (label) label.classList.add("ui-label-requerido");
    });
  }

  // El error se quita apenas la persona corrige el campo.
  function alCambiar(ev) {
    var campo = ev.target;
    if (campo && campo.classList && campo.classList.contains("ui-campo-invalido")) limpiarCampo(campo);
  }
  document.addEventListener("input", alCambiar, true);
  document.addEventListener("change", alCambiar, true);

  function iniciar() {
    marcarObligatorios();
    // Los formularios revisados por UIForm muestran sus propios mensajes.
    Array.prototype.forEach.call(document.querySelectorAll("form[data-ui-form]"), function (f) { f.noValidate = true; });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();

  window.UIForm = {
    validar: validar, error: error, limpiar: limpiar, limpiarCampo: limpiarCampo,
    errorServidor: errorServidor, enviando: enviando, marcarObligatorios: marcarObligatorios,
  };
})();
