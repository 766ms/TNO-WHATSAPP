"use strict";
const $ = id => document.getElementById(id);
const REFRESCO_MS = 15000;      // cada cuánto se vuelve a leer MAE_Sucursal
const REINTENTO_META = 4;       // si Meta falló, se reintenta cada 4 refrescos
const CAMPOS_FIJOS = ["envio", "plantilla", "nombre", "telefono", "documento", "fecha"];
let api, plantilla = null, valores = [], conWaba = false, ocupado = false, cargando = false;
let desdeMeta = false, ciclos = 0, ultimoPanel = "";

function el(tag, props = {}, ...hijos) {   // textContent: los datos nunca se interpretan como HTML
  const n = Object.assign(document.createElement(tag), props);
  n.append(...hijos);
  return n;
}
// ---------- isla dinámica: solo aparece cuando hay algo que avisar
const OCULTAR_TRAS = {exito: 5000, error: 8000};   // ms; el resto permanece mientras dure
let relojIsla;
function isla(fase, mensaje, hechos = 0, total = 0, enCurso = false) {
  clearTimeout(relojIsla);
  if (fase === "listo") return $("isla").classList.remove("visible");
  $("isla").classList.add("visible");
  if (!enCurso && OCULTAR_TRAS[fase])
    relojIsla = setTimeout(() => $("isla").classList.remove("visible"), OCULTAR_TRAS[fase]);
  $("isla").dataset.fase = fase;
  const pct = total ? Math.round(hechos / total * 100) : 0;
  let texto = mensaje;
  if (fase === "enviando" || fase === "validando" || fase === "pausa" || fase === "reintentando") {
    texto = fase === "enviando" ? "Enviando mensaje" : mensaje;
    if (total) texto += ` ${hechos}/${total} · ${pct}%`;
  }
  if ($("isla_texto").textContent !== texto) $("isla_texto").textContent = texto;
  $("isla_cuenta").textContent = "";
  $("isla_barra").style.width = total ? `${pct}%` : "0";
}
function fallo(texto) {
  $("error_general").textContent = texto;
  isla("error", texto);
}
function confirmar(titulo, texto, exigir = false) {
  const d = $("dlg_confirmar"), check = $("conf_check");
  $("conf_titulo").textContent = titulo; $("conf_texto").textContent = texto;
  $("conf_caja").hidden = !exigir; check.checked = false; $("conf_si").disabled = exigir;
  check.onchange = () => $("conf_si").disabled = !check.checked;
  d.returnValue = ""; d.showModal();
  return new Promise(ok => d.addEventListener("close", () => ok(d.returnValue === "si"), {once: true}));
}

// ---------- datos que llegan solos desde MAE_Sucursal
const telefonoBonito = c => !c ? "" : /^57\d{10}$/.test(c)
  ? `+57 ${c.slice(2, 5)} ${c.slice(5, 8)} ${c.slice(8)}` : "+" + c;
const nombreArchivo = ruta => (ruta || "").split("?")[0].split(/[\\/]/).pop();

const variable = auto => (plantilla?.variables || []).findIndex(v => v.auto === auto);
function pintarPanel(r) {
  const huella = JSON.stringify([r.sucursal, r.plantilla, r.valores, r.errores, r.avisos, r.recibo]);
  desdeMeta = r.plantillas_meta;
  if (huella === ultimoPanel) return;      // nada cambió: no se toca la pantalla
  ultimoPanel = huella;
  const s = r.sucursal || {};
  plantilla = r.plantilla; valores = r.valores || [];
  $("nombre").value = s.nombre || "";
  $("documento").value = valores[variable("documento")] || "";
  $("telefono").value = telefonoBonito(s.celular);
  $("plantilla").value = plantilla ? plantilla.etiqueta : "";
  const iNegocio = variable("compraventa");
  $("negocio").value = iNegocio >= 0 ? valores[iNegocio] || "" : "";
  $("fecha").value = s.fecha || "";
  $("b_fecha").hidden = variable("fecha") < 0;     // solo se ve si la plantilla lleva fecha
  armarArchivo();
  if (plantilla?.encabezado === "document" && r.recibo) {        // PDF automático: el último de la carpeta
    $("archivo").value = r.recibo.ruta || "";
    $("err_archivo").textContent = r.recibo.error || "";
    $("archivo_guia").textContent = `Se elige solo el PDF más reciente de ${r.recibo.carpeta}.`;
  }
  const avisosUnicos = [...new Set((r.avisos || []).filter(Boolean))];
  const yaAvisaBase = avisosUnicos.some(a => /mae_sucursal.*vac[ií]a|^base de datos:|^mae_sucursal:/i.test(a));
  const erroresPanel = {...(r.errores || {})};
  if (yaAvisaBase && /no hay registro en mae_sucursal/i.test(erroresPanel.envio || "")) {
    erroresPanel.envio = "";
  }
  for (const c of [...CAMPOS_FIJOS, "negocio"]) $("err_" + c).textContent = erroresPanel[c] || "";
  $("avisos").textContent = avisosUnicos.join("\n"); $("avisos").hidden = !avisosUnicos.length;
  previa();
}
function armarArchivo() {
  const tipo = plantilla?.encabezado;
  $("b_archivo").hidden = !tipo;
  if (!tipo) return;
  const img = tipo === "image";
  $("archivo_rotulo").textContent = img ? "Imagen del encabezado" : "Último recibo (PDF)";
  $("archivo_guia").textContent = img ? "JPG o PNG, máximo 5 MB." : "Archivo PDF.";
  $("elegir").hidden = !img;                        // el PDF no se busca a mano: se toma solo
  $("ver_pdf").hidden = img;                        // y se puede ver antes de enviar
}

// ---------- vista previa con el estilo de un mensaje de WhatsApp
function formato(texto) {     // *negrita* y _cursiva_, como en WhatsApp; sin HTML
  return texto.split(/(\*[^*\n]+\*|_[^_\n]+_)/).filter(Boolean).map(t =>
    /^\*[^*\n]+\*$/.test(t) ? el("strong", {textContent: t.slice(1, -1)})
    : /^_[^_\n]+_$/.test(t) ? el("em", {textContent: t.slice(1, -1)}) : t);
}
function textoMensaje() {
  const p = plantilla;
  if (!p) return "Aquí verás el mensaje en cuanto haya una plantilla para este envío.";
  const valor = i => valores[i] || `{{${i + 1}}}`;      // todo viene calculado por el servidor
  if (p.texto) return p.texto.replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n) => valor(n - 1));
  return (p.variables || []).map((v, i) => `${v.etiqueta}: ${valor(i)}`).join("\n");
}
function hora() {
  return new Date().toLocaleTimeString("es-CO", {hour: "numeric", minute: "2-digit"})
    .replace(/\s?([ap])\.?\s?m\.?/i, (_, x) => ` ${x.toLowerCase()}m`);
}
function previa() {
  const tipo = plantilla?.encabezado;
  $("p_adjunto").hidden = !tipo;
  if (tipo) {
    const img = tipo === "image";
    $("p_ico").textContent = img ? "IMG" : "PDF";
    $("p_archivo").textContent = nombreArchivo($("archivo").value) || (img ? "imagen.jpg" : "documento.pdf");
  }
  $("p_texto").replaceChildren(...formato(textoMensaje()));
  $("p_pie").textContent = plantilla?.pie || ""; $("p_pie").hidden = !plantilla?.pie;
  $("p_hora").textContent = hora();
}

// ---------- plantillas de Meta: se cargan solas al abrir
async function cargarPlantillas(silencio = false) {
  if (!conWaba || cargando || !api) return;
  cargando = true;
  let r;
  try {
    if (!silencio) isla("validando", "Consultando plantillas en Meta");
    r = await api.actualizar_plantillas();
  } catch (e) {
    r = {ok: false, error: String(e)};
  } finally { cargando = false; }
  if (!r || !r.ok) {            // el motivo llega en los avisos de la pantalla
    if (!silencio) isla("error", "No se pudieron leer las plantillas de Meta");
    return refrescar(true);
  }
  pintarPanel(r);
  if (!silencio) isla("exito", "Plantilla de recibo cargada desde Meta");
}
// ---------- siempre el último registro de MAE_Sucursal
async function refrescar(sinMeta = false) {
  if (ocupado || cargando || !api) return;
  ciclos++;
  if (!sinMeta && conWaba && !desdeMeta && ciclos % REINTENTO_META === 0) return cargarPlantillas(true);
  try {
    const r = await api.panel();
    if (r && r.ok) pintarPanel(r);
  } catch { /* puente ocupado o cerrando */ }
}

// ---------- botón «Recargar datos»: base de datos + Meta, con el error de cada parte
async function recargar() {
  if (ocupado || cargando || !api) return;
  cargando = true;
  const btn = $("recargar"), tip = $("tip_recargar");
  btn.disabled = true; btn.classList.add("girando");
  btn.setAttribute("aria-label", "Recargando...");
  if (tip) tip.textContent = "Recargando...";
  $("error_general").textContent = "";
  isla("validando", "Recargando base de datos y Meta");
  try {
    const r = await api.recargar();
    if (!r.ok) return fallo(r.error);
    conWaba = r.con_waba;
    ultimoPanel = "";                    // fuerza a repintar aunque los datos sean iguales
    pintarPanel(r);
    const errores = [];
    const baseVacia = /mae_sucursal.*vac[ií]a/i.test(r.recarga.base || "");
    if (r.recarga.base && !baseVacia) {
      errores.push("Error en la base de datos: " + r.recarga.base.replace(/^(Base de datos|Mae_sucursal|MAE_SUCURSAL): /i, ""));
    }
    if (r.recarga.meta) errores.push("Error con Meta: " + r.recarga.meta.replace(/^Plantillas de Meta: /, ""));
    if (errores.length) fallo(errores.join("\n"));
    else if (baseVacia) isla("exito", "Conexión al día (Mae_sucursal sin registros)");
    else isla("exito", "Datos recargados: base de datos y Meta al día");
  } catch (e) { fallo("No se pudo recargar: " + String(e)); }
  finally {
    cargando = false;
    btn.disabled = ocupado; btn.classList.remove("girando");
    btn.setAttribute("aria-label", "Recargar datos");
    if (tip) tip.textContent = "Recargar datos";
  }
}

// ---------- validación y envío
function limpiarErrores() {
  $("error_general").textContent = "";
  document.querySelectorAll("[aria-invalid]").forEach(e => e.removeAttribute("aria-invalid"));
  $("err_archivo").textContent = "";
  $("err_envio").textContent = "";
}
function mostrarErrores(errores) {
  let primero;
  const yaAvisaVacia = !$("avisos").hidden && /mae_sucursal.*vac[ií]a/i.test($("avisos").textContent || "");
  for (const [clave, texto] of Object.entries(errores)) {
    if (clave === "envio" && yaAvisaVacia && /no hay registro en mae_sucursal/i.test(texto || "")) {
      continue;   // evita duplicar el aviso de Mae_sucursal vacía debajo del banner superior
    }
    const msg = $("err_" + clave);
    if (msg) msg.textContent = texto; else $("error_general").textContent += texto + "\n";
    $(clave)?.setAttribute("aria-invalid", "true");
    primero ||= $(clave) || msg;
  }
  primero?.scrollIntoView({block: "center", behavior: "smooth"});
  const textos = Object.values(errores);
  isla("error", textos.length === 1 ? textos[0] : `Revisa ${textos.length} datos del envío: ${textos[0]}`);
}
const leer = () => ({archivo: $("archivo").value});
function bloquear(si) {
  ocupado = si;
  for (const id of ["bloqueable", "revisar", "recargar"]) $(id).disabled = si;
}
async function revisar(evento) {
  evento.preventDefault();
  if (ocupado || cargando || !api) return;
  limpiarErrores();
  const form = leer();          // se lee antes de bloquear
  $("resumen").textContent = "";
  bloquear(true);
  isla("validando", "Validando datos del envío");
  let iniciado = false;
  try {
    const r = await api.revisar(form);
    if (!r.ok) return fallo(r.error);
    if (r.errores) return mostrarErrores(r.errores);
    const adjunto = r.archivo ? ` con el archivo «${nombreArchivo(r.archivo)}»` : "";
    const texto = `Se enviará un mensaje REAL a ${r.destinatario} (${telefonoBonito(r.telefono)})${adjunto}.`;
    if (!await confirmar("Confirmar envío real", texto, r.marketing)) {
      await api.cancelar_revision();
      return isla("listo", "Listo / En espera");
    }
    if (r.archivo) form.archivo = r.archivo;          // se envía justo el archivo que se confirmó
    const e = await api.enviar(form, r.total);
    if (!e.ok) return fallo(e.error);
    if (e.errores) return mostrarErrores(e.errores);
    iniciado = true;
    $("detener").hidden = false; $("detener").disabled = false;
    seguir();
  } catch (e) { fallo(String(e)); }
  finally { if (!iniciado) bloquear(false); }
}
async function seguir() {
  let s;
  try { s = await api.estado(); }
  catch { s = {ok: false}; }
  if (!s.ok) { isla("reintentando", "Reconectando estado del envío", 0, 0, true); return setTimeout(seguir, 1500); }
  isla(s.fase, s.mensaje, s.hechos, s.total, s.activo);
  if (!s.activo) $("resumen").textContent = s.mensaje;
  $("registro").replaceChildren(...s.registro.slice().reverse().map(x => el("li", {className: x.tipo, textContent: x.texto})));
  if (s.activo) return setTimeout(seguir, 250);
  bloquear(false); $("detener").hidden = true;
  refrescar(true);
}

const BD_CAMPOS = ["negocio","server","port","host_manual","port_manual","user","password","database","backend","client_key","general"];
let modoBd = "odbc";

function limpiarHostPuertoCampo(inputHost, inputPort) {
  let raw = (inputHost.value || "").trim().replace(/^tcp:/i, "").trim();
  // Si el usuario pega 192.168.1.3:1433, 192.168.1.3,1433 o 192.168.1.3:1433:1433, separa sin duplicar
  let puertoExtraido = "";
  while (/^(.*?)[\s]*[,:]\s*(\d+)\s*$/.test(raw)) {
    const m = raw.match(/^(.*?)[\s]*[,:]\s*(\d+)\s*$/);
    if (!m || !m[1].trim()) break;
    puertoExtraido = m[2];
    raw = m[1].trim();
  }
  if (puertoExtraido) {
    inputHost.value = raw;
    inputPort.value = puertoExtraido;
  }
}

function cambiarModoBd(modo) {
  modoBd = modo === "manual" ? "manual" : "odbc";
  const esManual = modoBd === "manual";
  $("tab_odbc").classList.toggle("activo", !esManual);
  $("tab_manual").classList.toggle("activo", esManual);
  $("tab_odbc").setAttribute("aria-selected", String(!esManual));
  $("tab_manual").setAttribute("aria-selected", String(esManual));
  $("panel_odbc").hidden = esManual;
  $("panel_manual").hidden = !esManual;
  if (esManual && !$("bd_host_manual").value && $("bd_server").value) {
    $("bd_host_manual").value = $("bd_server").value.split("\\")[0];
    $("bd_port_manual").value = $("bd_port").value || "1433";
  } else if (!esManual && !$("bd_server").value && $("bd_host_manual").value) {
    $("bd_server").value = $("bd_host_manual").value;
    $("bd_port").value = $("bd_port_manual").value || "1433";
  }
}

function poblarDrivers(drivers, seleccionado = "") {
  const sel = $("bd_driver");
  sel.replaceChildren(el("option", {value: "auto", textContent: "Automático (prioridad recomendada)"}));
  for (const d of (drivers || [])) {
    sel.append(el("option", {value: d, textContent: d}));
  }
  if (seleccionado && (drivers || []).includes(seleccionado)) sel.value = seleccionado;
  else sel.value = "auto";
  const guia = $("bd_drivers_guia");
  if (drivers && drivers.length) {
    const detalle = `Detectados (${drivers.length}): ${drivers.join(" · ")}. Prioritario: ${drivers[0]}.`;
    guia.textContent = `Prioritario: ${drivers[0]} (${drivers.length} detectado${drivers.length === 1 ? "" : "s"})`;
    guia.title = detalle;
  } else {
    guia.textContent = "Sin drivers ODBC; respaldo pymssql/FreeTDS 7.3.";
    guia.title = "No se detectaron drivers ODBC de SQL Server; se usará respaldo pymssql/FreeTDS 7.3.";
  }
}

function leerFormBd() {
  limpiarHostPuertoCampo($("bd_server"), $("bd_port"));
  limpiarHostPuertoCampo($("bd_host_manual"), $("bd_port_manual"));
  return {
    mode: modoBd,
    driver: $("bd_driver").value,
    compraventa: $("bd_negocio").value,
    server: $("bd_server").value,
    port: $("bd_port").value,
    host: $("bd_host_manual").value,
    port_manual: $("bd_port_manual").value,
    user: $("bd_user").value,
    password: $("bd_password").value,
    database: $("bd_database").value,
    backend_url: $("bd_backend").value,
    client_key: $("bd_client_key").value,
  };
}

function pintarHallazgos(hallazgos) {
  const ul = $("bd_diagnostico");
  const prefijo = {ok: "✅ ", aviso: "⚠️ ", error: "❌ "};
  ul.replaceChildren(...(hallazgos || []).map(h =>
    el("li", {className: h.nivel || "aviso", textContent: (prefijo[h.nivel] || "• ") + h.texto})
  ));
  ul.hidden = !(hallazgos && hallazgos.length);
}

async function abrirBd(obligatorio = false) {
  const d = $("dlg_bd");
  $("err_bd_general").textContent = "";
  $("bd_progreso").hidden = true;
  $("bd_diagnostico").hidden = true;
  $("bd_diagnostico").replaceChildren();
  for (const k of BD_CAMPOS) { const elErr = $("err_bd_" + k); if (elErr) elErr.textContent = ""; }
  let st = {ok: false};
  try { st = await api.estado_bd(); }
  catch (e) { $("err_bd_general").textContent = String(e); }
  if (st.ok) {
    $("bd_backend").value = st.backend_url || st.webhook_defecto || "https://backend-tnowpp.vercel.app";
    if (st.compraventa) $("bd_negocio").value = st.compraventa;
    const c = st.conexion || {};
    poblarDrivers(st.drivers_odbc, c.driver || "");
    if (c.server) $("bd_server").value = c.server;
    if (c.host) $("bd_host_manual").value = c.host;
    if (c.port) { $("bd_port").value = c.port; $("bd_port_manual").value = c.port; }
    if (c.user) $("bd_user").value = c.user;
    if (c.database) $("bd_database").value = c.database;
    cambiarModoBd(c.mode || "odbc");
    $("bd_client_key").placeholder = st.tiene_client_key
      ? "Ya guardada: déjala vacía para conservarla"
      : "Clave revocable asignada (opcional si el Webhook entrega .env)";
    if (st.webhook_estado && (st.webhook_estado.mensaje || st.webhook_estado.error)) {
      $("bd_webhook_estado").textContent = st.webhook_estado.mensaje || st.webhook_estado.error;
    }
    if (st.ruta_log) {
      $("bd_log_ruta").textContent = `Log técnico: ${st.ruta_log} · Permisos: ${st.es_admin ? "Administrador" : "Usuario estándar"}`;
    }
  }
  $("bd_cancelar").hidden = obligatorio;
  $("bd_cerrar_x").hidden = obligatorio;
  d.returnValue = "";
  d.showModal();
  return new Promise(ok => d.addEventListener("close", () => ok(d.returnValue === "ok"), {once: true}));
}

async function sincronizarWebhookUI(silencioso = false) {
  const btn = $("btn_sync_webhook");
  const estado = $("bd_webhook_estado");
  if (btn) { btn.disabled = true; btn.textContent = "Sincronizando..."; }
  if (estado && !silencioso) estado.textContent = "Descargando configuración remota desde Vercel...";
  try {
    const payload = silencioso ? {} : {
      backend_url: $("bd_backend").value,
      client_key: $("bd_client_key").value,
    };
    const r = await api.sincronizar_webhook(payload);
    if (!r.ok) {
      if (estado && !silencioso) estado.textContent = "Error: " + r.error;
      return r;
    }
    conWaba = r.con_waba;
    if (estado) {
      estado.textContent = r.error_webhook
        ? "⚠️ " + r.error_webhook
        : "✅ " + (r.mensaje || "Webhook sincronizado.");
    }
    if (!silencioso) {
      if (r.sincronizado) isla("exito", r.mensaje || "Webhook sincronizado en memoria");
      else if (r.error_webhook) isla("error", r.error_webhook);
    }
    return r;
  } catch (e) {
    if (estado && !silencioso) estado.textContent = "Error al sincronizar: " + String(e);
    return {ok: false};
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "Sincronizar Webhook"; }
  }
}

async function diagnosticarBd() {
  const btn = $("btn_diagnostico");
  btn.disabled = true; btn.textContent = "Diagnosticando...";
  $("err_bd_general").textContent = "";
  try {
    const r = await api.diagnosticar(leerFormBd());
    if (!r.ok) { $("err_bd_general").textContent = r.error; return; }
    if (r.drivers_odbc) poblarDrivers(r.drivers_odbc, $("bd_driver").value);
    pintarHallazgos(r.hallazgos);
    if (r.ruta_log) {
      $("bd_log_ruta").textContent = `Log técnico: ${r.ruta_log} · Permisos: ${r.es_admin ? "Administrador" : "Usuario estándar"}`;
    }
  } catch (e) {
    $("err_bd_general").textContent = "Error en autodiagnóstico: " + String(e);
  } finally {
    btn.disabled = false; btn.textContent = "Diagnosticar conexión";
  }
}

async function ejecutarReparacion(metodo, btnId, textoCurso, textoNormal) {
  const btn = $(btnId);
  btn.disabled = true; btn.textContent = textoCurso;
  $("err_bd_general").textContent = "";
  try {
    const r = await api[metodo](leerFormBd());
    if (!r.ok) {
      pintarHallazgos([{nivel: "error", texto: r.error}]);
      return;
    }
    pintarHallazgos([{nivel: "ok", texto: r.mensaje || "Reparación completada."}]);
    isla("exito", r.mensaje || "Reparación completada");
  } catch (e) {
    pintarHallazgos([{nivel: "error", texto: String(e)}]);
  } finally {
    btn.disabled = false; btn.textContent = textoNormal;
  }
}

const dormir = ms => new Promise(ok => setTimeout(ok, ms));
async function guardarBd(evento) {
  evento.preventDefault();
  if ($("bd_guardar").disabled) return;
  for (const k of BD_CAMPOS) { const elErr = $("err_bd_" + k); if (elErr) elErr.textContent = ""; }
  const form = leerFormBd();
  const progreso = $("bd_progreso");
  $("bd_guardar").disabled = true; $("bd_cancelar").disabled = true; $("bd_cerrar_x").disabled = true;
  $("bd_guardar").textContent = "Conectando...";
  progreso.hidden = false; progreso.textContent = "Validando los datos...";
  let terminado = false;
  try {
    const r = await api.guardar_bd(form);
    if (!r.ok) { $("err_bd_general").textContent = r.error; return; }
    if (r.errores) {
      for (const [k, v] of Object.entries(r.errores)) {
        const e = $("err_" + k);
        if (e && !e.closest("[hidden]")) e.textContent = v; else $("err_bd_general").textContent = v;
      }
      return;
    }
    const limite = Date.now() + 90000;
    let fallos = 0;
    while (Date.now() < limite) {
      await dormir(400);
      let s;
      try { s = await api.estado_conexion(); } catch { s = {ok: false}; }
      if (!s.ok) { if (++fallos > 20) throw new Error("La app dejó de responder. Ciérrala y ábrela de nuevo."); continue; }
      fallos = 0;
      if (s.mensaje) progreso.textContent = s.mensaje + "...";
      if (s.error) throw new Error(s.error);
      if (s.hecha && !s.activa) { terminado = true; break; }
    }
    if (!terminado) throw new Error("Tardó demasiado. Revisa diagnostico.log junto al ejecutable.");
    $("dlg_bd").returnValue = "ok";
    $("dlg_bd").close();
    isla("exito", "Conexión guardada");
    try {
      const p = await api.inicio();
      if (p.ok) { conWaba = p.con_waba; ultimoPanel = ""; pintarPanel(p); }
    } catch (e) { fallo(String(e)); }
    if (!desdeMeta) cargarPlantillas();
  } catch (e) {
    $("err_bd_general").textContent = String(e.message || e);
  } finally {
    progreso.hidden = true;
    $("bd_guardar").disabled = false; $("bd_cancelar").disabled = false; $("bd_cerrar_x").disabled = false;
    $("bd_guardar").textContent = "Guardar y conectar";
  }
}

async function abrirAplicacion() {
  isla("validando", "Sincronizando Webhook y conectando con SQL Server");
  // Descarga en memoria variables .env desde https://backend-tnowpp.vercel.app al iniciar
  await sincronizarWebhookUI(true);
  const r = await api.inicio();
  if (!r.ok) return fallo(r.error);
  conWaba = r.con_waba;
  pintarPanel(r);
  const bd = await api.estado_bd();
  if (bd.ok && !bd.configurada) {
    await abrirBd(true);
  } else {
    isla("listo", "Listo / En espera");
  }
  cargarPlantillas();
  setInterval(refrescar, REFRESCO_MS);
}

function conectarEventos() {
  $("formulario").onsubmit = revisar;
  $("form_bd").onsubmit = guardarBd;
  $("recargar").onclick = recargar;
  $("bd_cancelar").onclick = () => $("dlg_bd").close();
  $("bd_cerrar_x").onclick = () => $("dlg_bd").close();
  $("cfg_bd_btn").onclick = () => abrirBd(false);
  $("tab_odbc").onclick = () => cambiarModoBd("odbc");
  $("tab_manual").onclick = () => cambiarModoBd("manual");
  $("bd_server").addEventListener("blur", () => limpiarHostPuertoCampo($("bd_server"), $("bd_port")));
  $("bd_host_manual").addEventListener("blur", () => limpiarHostPuertoCampo($("bd_host_manual"), $("bd_port_manual")));
  $("btn_sync_webhook").onclick = () => sincronizarWebhookUI(false);
  $("btn_diagnostico").onclick = diagnosticarBd;
  $("btn_reparar_sql").onclick = () => ejecutarReparacion("reparar_sql", "btn_reparar_sql", "Iniciando SQL...", "Iniciar servicio SQL");
  $("btn_reparar_tcp").onclick = () => ejecutarReparacion("reparar_tcp", "btn_reparar_tcp", "Activando TCP/IP...", "Activar TCP/IP 1433");
  $("formulario").addEventListener("input", e => {
    if (e.target.id) { e.target.removeAttribute("aria-invalid"); const m = $("err_" + e.target.id); if (m) m.textContent = ""; }
    previa();
  });
  $("elegir").onclick = async () => {
    if (!plantilla?.encabezado) return;
    const r = await api.elegir_archivo(plantilla.encabezado);
    if (!r.ok) return fallo(r.error);
    if (r.ruta) { $("archivo").value = r.ruta; $("err_archivo").textContent = ""; previa(); }
  };
  $("detener").onclick = () => { $("detener").disabled = true; api.detener(); };
  $("ver_pdf").onclick = verPdf;
  $("pdf_cerrar").onclick = () => $("dlg_pdf").close();
  $("dlg_pdf").addEventListener("close", () => {
    $("pdf_marco").src = "about:blank";
    if (urlPdf) { URL.revokeObjectURL(urlPdf); urlPdf = ""; }
  });
  $("pdf_abrir").onclick = async () => {
    const r = await api.abrir_recibo();
    if (!r.ok) $("pdf_error").textContent = r.error;
  };
}

// ---------- vista previa del PDF que se va a enviar (el último recibo)
let urlPdf = "";
async function verPdf() {
  if (!api) return;
  const d = $("dlg_pdf");
  if (urlPdf) { URL.revokeObjectURL(urlPdf); urlPdf = ""; }
  $("pdf_error").textContent = ""; $("pdf_titulo").textContent = "Vista previa del PDF";
  $("pdf_marco").src = "about:blank"; $("pdf_marco").hidden = true;
  if (!d.open) d.showModal();
  let r;
  try { r = await api.vista_previa_pdf(); }
  catch (e) { $("pdf_error").textContent = String(e); return; }
  if (!d.open) return;
  if (!r.ok) { $("pdf_error").textContent = r.error; return; }
  const bytes = Uint8Array.from(atob(r.base64), c => c.charCodeAt(0));
  urlPdf = URL.createObjectURL(new Blob([bytes], {type: "application/pdf"}));
  $("pdf_titulo").textContent = r.nombre;
  $("pdf_marco").src = urlPdf; $("pdf_marco").hidden = false;
}

async function iniciar() {
  api = window.pywebview.api;
  conectarEventos();
  try { await abrirAplicacion(); }
  catch (e) { fallo(String(e)); }
}
window.addEventListener("pywebviewready", iniciar, {once: true});
