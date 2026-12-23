import {localDateKey, selectedMonth, matchesMonth, monthLabel, lastDayOfMonth} from './period-filter.mjs';

async function api(path, options = {}) {
  const init = { credentials: 'same-origin', ...options };
  if (init.body && !(init.body instanceof FormData)) {
    init.headers = { 'Content-Type': 'application/json', ...init.headers };
    init.body = JSON.stringify(init.body);
  }
  const response = await fetch('/api' + path, init);
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401 && path !== '/login') {
      document.querySelectorAll('dialog[open]').forEach(d => d.close());
      mostrarLogin();
    }
    throw Object.assign(new Error(data.error || 'No se pudo completar la solicitud.'), {status:response.status});
  }
  return data;
}
const $ = s => document.querySelector(s);
let user = null, rol = null, items = [], verLista = [], cargando = false, selectedDesigner = null, designers = [], loadGeneration = 0, loadingScope = null, designersLoading = false;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => '$' + Number(n || 0).toLocaleString('es-MX', { maximumFractionDigits: 2 });
const pagoDe = m => Array.isArray(m.pagos) ? m.pagos[0] : m.pagos;
const imgUrl = p => p ? '/api/images/' + encodeURIComponent(p) : '';
const versionesDe = m => Array.isArray(m.imagenes) && m.imagenes.length ? m.imagenes : [m.imagen_path];
const versionsIcon = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.7"/></svg>';
const versionsBadge = m => versionesDe(m).length > 1 ? `<button class="versions-button" type="button" data-versions="${m.id}" aria-label="Ver ${versionesDe(m).length} versiones de ${esc(m.titulo)}" aria-haspopup="dialog" title="Ver versiones">${versionsIcon}<span>${versionesDe(m).length}</span></button>` : '';


const fmtFecha = f => f ? new Date(f + 'T00:00:00').toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const estado = m => { const p = pagoDe(m); if (!p || p.monto == null) return 'sinprecio'; return p.pagado ? 'pagada' : 'pendiente'; };
const ETIQ = { pagada: 'Pagada', pendiente: 'Por cobrar', sinprecio: 'Sin precio' };
const miConfirmacion = p => !!p?.confirmado_disenador_at;
function estadoConfirmacion(p) {
  if (p?.monto == null) return 'Sin monto asignado';
  return p.pagado ? 'Pago recibido' : 'Pendiente de recibir';
}
let clients=[];
const stageName=k=>k==='MEDIAS'||k==='medias'?'A MEDIAS':k;
const stageLabel=m=>stageName(m.etapa)||'Sin etapa';
async function cargarClientes(){const data=await api('/clients');clients=data.clients;}
function clientOptions(id){return '<option value="">Elige un cliente</option>'+clients.map(c=>`<option value="${c.id}" ${id===c.id?'selected':''}>${esc(c.nombre)}</option>`).join('');}
function navegar(view){
 for(const [id,name] of [['designersScreen','team'],['trackerScreen','tracker'],['pricingScreen','pricing']])$('#'+id).hidden=view!==name;
 $('#navEquipo').classList.toggle('active',view!=='pricing');$('#btnPrecios').classList.toggle('active',view==='pricing');
}
function pintarPrecios(){
 const q=$('#clientSearch').value.trim().toLowerCase();
 $('#pricingList').innerHTML=clients.filter(c=>c.nombre.toLowerCase().includes(q)).map(c=>`<button type="button" class="price-row" data-client="${c.id}"><span class="client-name"><span class="client-initial">${esc(c.nombre.slice(0,1))}</span><b>${esc(c.nombre)}</b></span><span class="base-price"><small>PRECIO BASE</small><b>${c.base==null?'Sin configurar':money(c.base)}</b></span><span class="rate-pills">${['sketch','imagen','medias','full'].map(k=>`<span><small>${stageName(k.toUpperCase())}</small><b>${c[k]==null?'—':c[k]+'%'}</b></span>`).join('')}</span><span class="price-edit">Editar</span></button>`).join('')||'<div class="empty muted">No hay clientes que coincidan.</div>';
}
async function abrirPrecios(){navegar('pricing');$('#pricingError').hidden=true;try{await cargarClientes();pintarPrecios();}catch(e){mostrarError('#pricingError',e.message);}}
$('#btnPrecios').addEventListener('click',abrirPrecios);
$('#navEquipo').addEventListener('click',mostrarDisenadores);
$('#clientSearch').addEventListener('input',pintarPrecios);
function abrirTarifa(id){const c=clients.find(c=>c.id===id);if(!c)return;const f=$('#tariffForm');f.reset();for(const k of ['id','revision','base','sketch','imagen','medias','full'])f.elements.namedItem(k).value=c[k]??'';$('#tariffTitle').textContent=c.nombre;$('#tariffError').hidden=true;previewTarifa();$('#dlgTarifa').showModal();}
$('#pricingList').addEventListener('click',e=>{const row=e.target.closest('[data-client]');if(row)abrirTarifa(row.dataset.client);});
function previewTarifa(){const f=$('#tariffForm');for(const k of ['sketch','imagen','medias','full'])$('#preview-'+k).textContent=f.elements.base.value!==''&&f.elements[k].value!==''?money(Math.round(+f.elements.base.value * +f.elements[k].value)/100):'Sin configurar';}
$('#tariffForm').addEventListener('input',previewTarifa);
$('#tariffForm').addEventListener('submit',async e=>{e.preventDefault();const f=e.target,btn=f.querySelector('[type=submit]');btn.disabled=true;$('#tariffError').hidden=true;try{const body={revision:+f.elements.revision.value};for(const k of ['base','sketch','imagen','medias','full'])body[k]=f.elements[k].value===''?null:+f.elements[k].value;await api('/clients/'+f.elements.id.value,{method:'PUT',body});$('#dlgTarifa').close();await abrirPrecios();}catch(err){mostrarError('#tariffError',err.message);}finally{btn.disabled=false;}});
let clientFromThumbnail=false;
function abrirNuevoCliente(fromThumbnail=false){clientFromThumbnail=fromThumbnail;$('#clientForm').reset();$('#clientError').hidden=true;$('#dlgClient').showModal();}
$('#btnAddClient').addEventListener('click',()=>abrirNuevoCliente());
$('#btnFormAddClient').addEventListener('click',()=>abrirNuevoCliente(true));
$('#clientForm').addEventListener('submit',async e=>{
 e.preventDefault();const f=e.target,btn=f.querySelector('[type=submit]');btn.disabled=true;$('#clientError').hidden=true;
 try{
  const r=await api('/clients',{method:'POST',body:{nombre:f.elements.nombre.value.trim()}});
  await cargarClientes();
  if(clientFromThumbnail){
   $('#form').elements.namedItem('client_id').innerHTML=clientOptions(r.id);
   $('#dlgClient').close();$('#form').elements.namedItem('client_id').focus();
  }else{
   $('#dlgClient').close();pintarPrecios();abrirTarifa(r.id);
  }
 }catch(err){mostrarError('#clientError',err.message);}finally{btn.disabled=false;}
});

/* ---------- sesión ---------- */
async function iniciar() {
  try {
    const state = await api('/session');
    if (state.user) await entrar(state.user); else mostrarLogin();
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  } catch (error) { mostrarLogin(); mostrarError('#loginError', error.message); }
}
function avatarHtml(person, large = false) {
  const name = person.nombre || person.username;
  const extra = large ? ' avatar-large' : '';
  return person.avatar_version
    ? `<img class="avatar${extra}" src="/api/avatars/${encodeURIComponent(person.id)}?v=${encodeURIComponent(person.avatar_version)}" alt="Foto de ${esc(name)}">`
    : `<span class="avatar avatar-placeholder${extra}" aria-label="Sin foto de ${esc(name)}">${esc(name.slice(0, 1).toUpperCase())}</span>`;
}
function renderPerfil() {
  $('#whoAvatar').innerHTML = avatarHtml(user);
  $('#whoName').textContent = (user.nombre || user.username) + (rol === 'disenador' ? ' · Diseñador' : ' · Encargado');
}
function limpiarLista() {
  loadGeneration++; cargando = false; loadingScope = null;
  items = []; verLista = [];
  $('#q').value = ''; $('#fEstado').value = ''; $('#fProceso').value = ''; $('#fCliente').innerHTML = '<option value="">Todos los clientes</option>';
  $('#listaClientes').replaceChildren(); pintar();
}
function mostrarLogin() {
  loadGeneration++; user = null; rol = null; items = []; verLista = []; selectedDesigner = null; designers = [];
  cargando = false; loadingScope = null;
  $('#grid').replaceChildren(); $('#designersGrid').replaceChildren(); $('#whoName').textContent = ''; $('#whoAvatar').replaceChildren();
  clients=[];$('#pricingScreen').hidden=true;$('#login').hidden = false; $('#app').hidden = true; $('#trackerScreen').hidden = true; $('#designersScreen').hidden = true;
}
async function cargarDisenadores() {
  if (designersLoading || !user || rol !== 'encargado') return;
  designersLoading = true; const accountId = user.id;
  try {
    const data = await api('/designers');
    if (!user || user.id !== accountId || rol !== 'encargado') return;
    designers = data.designers;
    $('#designersGrid').innerHTML = designers.map(d => `<button class="designer-card" type="button" data-designer="${d.id}">${avatarHtml(d, true)}<span class="designer-card-name"><b>${esc(d.nombre || d.username)}</b><small>@${esc(d.username)}</small></span><div class="designer-card-stats"><span><b>${d.stats?.total||0}</b><small>Miniaturas</small></span><span><b>${money(d.stats?.pendiente||0)}</b><small>Por pagar</small></span><span><b>${d.stats?.sinprecio||0}</b><small>Sin precio</small></span></div><span class="designer-card-link">Ver miniaturas</span></button>`).join('') || '<p class="muted">Todavía no hay diseñadores.</p>';
    $('#designersError').hidden = true;
    if (selectedDesigner) {
      const updated = designers.find(d => d.id === selectedDesigner.id);
      if (updated) { selectedDesigner = updated; $('#activeDesigner').innerHTML = avatarHtml(updated) + `<b>${esc(updated.nombre || updated.username)}</b>`; }
    }
  } catch (error) { if (user) mostrarError('#designersError', error.message); }
  finally { designersLoading = false; }
}
async function mostrarDisenadores() {
  selectedDesigner = null; limpiarLista();
  navegar('team');
  await cargarDisenadores();
}
async function entrar(u) {
  user = u; rol = u.rol; selectedDesigner = null; renderPerfil();
  $('#fPeriodo').value='this';
  $('#fMesLabel').hidden=true;
  $('#managerNav').hidden=rol!=='encargado';$('#quickFooter').hidden=rol!=='disenador';$('#trackerTitle').textContent=rol==='disenador'?'Tus miniaturas':'Miniaturas del equipo';
  await cargarClientes();
  $('#btnNueva').hidden = rol !== 'disenador';
  $('#login').hidden = true; $('#app').hidden = false;
  $('#designerContext').hidden = rol !== 'encargado';
  if (rol === 'encargado') await mostrarDisenadores();
  else {
    selectedDesigner = u; limpiarLista();
    navegar('tracker');
    await cargar();
  }
}
$('#designersGrid').addEventListener('click', async e => {
  const card = e.target.closest('[data-designer]'); if (!card) return;
  const designer = designers.find(d => d.id === card.dataset.designer); if (!designer) return;
  selectedDesigner = designer; limpiarLista();
  $('#activeDesigner').innerHTML = avatarHtml(designer) + `<b>${esc(designer.nombre || designer.username)}</b>`;
  navegar('tracker');
  await cargar();
});
$('#btnCambiarDesigner').addEventListener('click', mostrarDisenadores);

$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, btn = f.querySelector('button[type=submit]');
  btn.disabled = true; $('#loginError').hidden = true;
  try {
    const data = await api('/login', { method: 'POST', body: { username: f.elements.namedItem('username').value.trim(), password: f.password.value } });
    f.reset(); await entrar(data.user);
  } catch (error) { mostrarError('#loginError', error.message); }
  finally { btn.disabled = false; }
});
$('#btnSalir').addEventListener('click', async () => {
  try { await api('/logout', {method:'POST', body:{}}); mostrarLogin(); }
  catch (error) { alert(error.message); }
});
let profilePreviewUrl = null;
$('#btnPerfil').addEventListener('click', () => {
  $('#profileForm').reset(); $('#profileError').hidden = true;
  $('#profileUsername').textContent = user.username;
  $('#profileAvatar').innerHTML = avatarHtml(user, true);
  $('#dlgPerfil').showModal();
});
$('#profilePhoto').addEventListener('change', e => {
  if (profilePreviewUrl) URL.revokeObjectURL(profilePreviewUrl);
  const file = e.target.files[0]; if (!file) return;
  profilePreviewUrl = URL.createObjectURL(file);
  $('#profileAvatar').innerHTML = `<img class="avatar avatar-large" src="${esc(profilePreviewUrl)}" alt="Vista previa de tu foto">`;
});
$('#dlgPerfil').addEventListener('close', () => {
  if (profilePreviewUrl) {URL.revokeObjectURL(profilePreviewUrl); profilePreviewUrl = null;}
  $('#profileForm').reset();
});
$('#profileForm').addEventListener('submit', async e => {
  e.preventDefault(); const btn = e.target.querySelector('[type=submit]'); btn.disabled = true;
  $('#profileError').hidden = true;
  try {
    const file = $('#profilePhoto').files[0]; if (!file) throw new Error('Selecciona una foto.');
    const body = new FormData(); body.set('photo', await optimizarFotoPerfil(file), 'perfil.webp');
    const result = await api('/profile/photo', {method:'PUT', body});
    user = result.user; renderPerfil();
    if (rol === 'disenador') selectedDesigner = user;
    $('#dlgPerfil').close();
  } catch(error) { mostrarError('#profileError', error.message); }
  finally {btn.disabled = false;}
});
async function optimizarFotoPerfil(file) {
  if (file.size > 20 * 1024 * 1024) throw new Error('Usa una foto de menos de 20 MB.');
  let bitmap;
  try {bitmap = await createImageBitmap(file);} catch {throw new Error('No se pudo leer la foto. Usa PNG, JPG o WebP.');}
  try {
    const side = Math.min(bitmap.width, bitmap.height), canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    canvas.getContext('2d').drawImage(bitmap, (bitmap.width-side)/2, (bitmap.height-side)/2, side, side, 0, 0, 256, 256);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.9));
    if (!blob || blob.size > 250000) throw new Error('Usa una foto más pequeña.');
    return blob;
  } finally {bitmap.close();}
}

$('#btnPassword').addEventListener('click', () => {$('#passwordError').hidden=true;$('#passwordForm').reset();$('#dlgPassword').showModal();});
$('#passwordForm').addEventListener('submit', async e => {
  e.preventDefault(); const f=e.target, btn=f.querySelector('[type=submit]'); btn.disabled=true;
  $('#passwordError').hidden=true;
  try {
    await api('/password', {method:'POST',body:Object.fromEntries(new FormData(f))});
    f.reset(); $('#dlgPassword').close(); alert('Contraseña actualizada. Se cerraron las demás sesiones.');
  } catch(error) {mostrarError('#passwordError',error.message);}
  finally {btn.disabled=false;}
});

function mostrarError(sel, msg) { const el = $(sel); el.textContent = msg; el.hidden = false; }

/* ---------- datos ---------- */
async function cargar() {
  if (!user || (rol === 'encargado' && !selectedDesigner)) return;
  const scope = rol === 'encargado' ? selectedDesigner.id : user.id;
  if (cargando && loadingScope === scope) return;
  cargando = true; loadingScope = scope;
  const generation = ++loadGeneration, accountId = user.id;
  try {
    const all = []; let offset = 0;
    do {
      const page = await api('/miniaturas?offset=' + offset + '&designer_id=' + encodeURIComponent(scope));
      all.push(...page.data); offset = page.nextOffset;
    } while (offset !== null);
    if (!user || user.id !== accountId || generation !== loadGeneration) return;
    items = all;
  } catch (error) {
    if (!user || user.id !== accountId || generation !== loadGeneration) return;
    $('#vacio').hidden = false; $('#vacio').textContent = 'No se pudieron cargar las miniaturas: ' + error.message; return;
  } finally { if (generation === loadGeneration) cargando = false; }
  const clientes = [...new Set(items.map(m => m.cliente))].sort((a, b) => a.localeCompare(b));
  const sel = $('#fCliente'), actual = sel.value;
  sel.innerHTML = '<option value="">Todos los clientes</option>' + clientes.map(c => `<option>${esc(c)}</option>`).join('');
  sel.value = clientes.includes(actual) ? actual : '';
  $('#listaClientes').innerHTML = clientes.map(c => `<option value="${esc(c)}">`).join('');
  pintar();
}

function filtrar() {
  const q = $('#q').value.trim().toLowerCase(), c = $('#fCliente').value, e = $('#fEstado').value, proceso = $('#fProceso').value;
  const month = selectedMonth($('#fPeriodo').value, $('#fMes').value);
  return items.filter(m => {
    if (!matchesMonth(m.fecha, month)) return false;
    if (c && m.cliente !== c) return false;
    if (e && estado(m) !== e) return false;
    if (proceso && (proceso === 'sinetapa' ? !!m.etapa : m.etapa !== proceso)) return false;
    if (!q) return true;
    const p = pagoDe(m);
    return [m.titulo, m.cliente, m.notas, p?.nota].some(t => (t || '').toLowerCase().includes(q));
  });
}

function pintar() {
  verLista = filtrar();
  let pagado = 0, pend = 0, sin = 0;
  verLista.forEach(m => {
    const s = estado(m), p = pagoDe(m);
    if (s === 'pagada') pagado += +p.monto; else if (s === 'pendiente') pend += +p.monto; else sin++;
  });
  $('#stPagado').textContent = money(pagado);
  $('#stPendiente').textContent = money(pend);
  $('#stSinPrecio').textContent = sin;
  $('#stTotal').textContent = verLista.length;
  const month = selectedMonth($('#fPeriodo').value, $('#fMes').value);
  const total = verLista.length;
  $('#periodoResumen').textContent = `${total} ${total === 1 ? 'miniatura' : 'miniaturas'} · ${monthLabel(month)}`;
  $('#grid').innerHTML = verLista.map(m => {
    const s = estado(m), p = pagoDe(m);
    return `<article class="card" data-id="${m.id}"><button class="card-open" type="button" data-detail="${m.id}" aria-label="Abrir miniatura ${esc(m.titulo)}">
      <div class="card-cover"><img class="thumb" loading="lazy" src="${esc(imgUrl(m.imagen_path))}" alt=""></div>
      <div class="info"><h3>${esc(m.titulo)}</h3>
        <div class="meta"><span>${esc(m.cliente)}</span>
        <span class="badge ${s}" aria-label="${ETIQ[s]}: ${p?.monto==null?'Sin precio':money(p.monto)}">${s === 'sinprecio' ? ETIQ[s] : money(p.monto)}</span></div>
        <div class="card-bottom"><time datetime="${esc(m.fecha)}">${fmtFecha(m.fecha)}</time><span class="stage-tag">${esc(stageLabel(m))}</span></div></div></button>${versionsBadge(m)}</article>`;
  }).join('');
  const vacio = $('#vacio');
  vacio.hidden = verLista.length > 0;
  vacio.textContent = items.length ? 'Ninguna miniatura coincide con la búsqueda.' : (rol === 'disenador' ? 'Aún no hay miniaturas. Agrega la primera con “Nueva miniatura”.' : 'Aún no hay miniaturas registradas.');
}
$('#fMes').value = localDateKey().slice(0, 7);
$('#fPeriodo').addEventListener('change', () => {
  $('#fMesLabel').hidden = $('#fPeriodo').value !== 'custom';
  pintar();
});
['#q', '#fCliente', '#fProceso', '#fEstado', '#fMes'].forEach(s => $(s).addEventListener('input', pintar));
$('#grid').addEventListener('click', e => {
  const versions=e.target.closest('[data-versions]');
  if(versions){abrirVersiones(versions.dataset.versions);return;}
  const detail=e.target.closest('[data-detail]');if(detail)abrirDetalle(detail.dataset.detail);
});

function abrirVersiones(id){
  const m=items.find(x=>x.id===id);if(!m)return;
  const images=versionesDe(m),root=$('#versionesContenido'),dialog=$('#dlgVersiones');let current=0;
  root.innerHTML=`<header class="viewer-header"><div><span class="eyebrow">${versionsIcon} VERSIONES</span><h2 id="versionesTitulo">${esc(m.titulo)}</h2><p class="muted">${esc(m.cliente)} · ${fmtFecha(m.fecha)}</p></div><button class="icon-close" type="button" data-cerrar aria-label="Cerrar versiones">×</button></header>
    <div class="viewer-stage" id="viewerPanel" role="tabpanel" aria-label="Vista de la versión"><img id="viewerImage" src="${esc(imgUrl(images[0]))}" alt="${esc(m.titulo)} · versión 1"><button class="viewer-arrow viewer-prev" type="button" aria-label="Versión anterior" ${images.length<2?'hidden':''}>‹</button><button class="viewer-arrow viewer-next" type="button" aria-label="Versión siguiente" ${images.length<2?'hidden':''}>›</button><span class="viewer-count" id="viewerCount" role="status" aria-live="polite">1 / ${images.length}</span></div>
    <div class="viewer-bottom"><span class="viewer-caption">Elige una versión</span><div class="viewer-tabs" role="tablist" aria-label="Versiones de la miniatura">${images.map((image,i)=>`<button type="button" class="viewer-tab" role="tab" aria-selected="${i===0}" aria-controls="viewerPanel" tabindex="${i===0?0:-1}" data-viewer-index="${i}" aria-label="Versión ${i+1}"><img src="${esc(imgUrl(image))}" alt="" loading="lazy"><span>V${i+1}</span></button>`).join('')}</div></div>`;
  function show(index){
    current=(index+images.length)%images.length;
    $('#viewerImage').src=imgUrl(images[current]);$('#viewerImage').alt=`${m.titulo} · versión ${current+1}`;
    $('#viewerCount').textContent=`${current+1} / ${images.length}`;
    root.querySelectorAll('[data-viewer-index]').forEach(tab=>{const selected=+tab.dataset.viewerIndex===current;tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;});
  }
  root.querySelector('.viewer-prev').addEventListener('click',()=>show(current-1));
  root.querySelector('.viewer-next').addEventListener('click',()=>show(current+1));
  root.querySelector('.viewer-tabs').addEventListener('click',e=>{const tab=e.target.closest('[data-viewer-index]');if(tab)show(+tab.dataset.viewerIndex);});
  root.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();show(e.key==='Home'?0:e.key==='End'?images.length-1:current+(e.key==='ArrowLeft'?-1:1));if(e.target.closest('[role=tab]'))root.querySelector('[aria-selected=true]').focus();};
  dialog.showModal();
}
$('#dlgVersiones').addEventListener('close',()=>{$('#versionesContenido').replaceChildren();$('#versionesContenido').onkeydown=null;});

/* ---------- detalle y pago ---------- */
function abrirDetalle(id) {
  const m = items.find(x => x.id === id); if (!m) return;
  const p = pagoDe(m) || {};
  const manager=rol==='encargado';
  const pagoHtml=manager?`<form class="pago" id="formPago"><div class="section-heading"><h3>Importe del diseñador</h3><span class="badge ${estado(m)}">${p.monto==null?'Sin precio':money(p.monto)}</span></div>
   <div class="row"><label>Modo de precio<select name="mode"><option value="automatico" ${p.origen==='automatico'||p.monto==null?'selected':''}>Automático por etapa</option><option value="manual" ${p.origen==='manual'&&p.monto!=null?'selected':''}>Importe manual</option></select></label><label>Etapa<select name="etapa"><option value="">Elige una etapa</option>${['SKETCH','IMAGEN','MEDIAS','FULL'].map(k=>`<option value="${k}" ${m.etapa===k?'selected':''}>${stageName(k)}</option>`).join('')}</select></label></div>
   <label>Cliente<select name="client_id">${clientOptions(m.client_id)}</select></label>
   <div id="manualFields" class="row"><label>Monto · MXN<input type="number" name="monto" min="0" max="999999999" step="0.01" value="${p.monto??''}"></label><label>Fecha de pago<input type="date" name="fecha_pago" value="${p.fecha_pago||lastDayOfMonth()}"></label></div>
   <p id="autoPreview" class="auto-preview"></p><p class="muted">El diseñador confirma cuando recibe su pago.</p><p id="pagoError" class="error" hidden></p><div class="actions"><span class="spacer"></span><button class="btn primary" type="submit">Guardar</button></div></form>`:
   `<section class="pago"><div class="payment-total"><div><small class="muted">TU IMPORTE · MXN</small><b class="amount ${estado(m)}">${p.monto==null?'Sin precio':money(p.monto)}</b></div><span class="stage-tag">${esc(stageLabel(m))}</span></div>
   ${p.fecha_pago?`<p class="muted">Fecha de pago: ${fmtFecha(p.fecha_pago)}</p>`:''}
   ${p.monto!=null?`<p id="confirmError" class="error" hidden></p><button id="btnConfirmarMini" class="btn ${p.pagado?'ghost':'success'}" type="button">${p.pagado?'Retirar confirmación':'✓ Confirmar que recibí el pago'}</button>`:''}</section>`;
  $('#detalle').innerHTML=`<div class="dialog-heading"><span class="eyebrow">${manager?'REVISIÓN DE MINIATURA':'TU MINIATURA'}</span><button class="icon-close" type="button" data-cerrar aria-label="Cerrar">×</button></div>
   <section id="versionGallery" class="version-gallery" aria-label="Versiones de la miniatura"><div class="gallery-main"><img id="versionMain" class="big" src="${esc(imgUrl(m.imagen_path))}" alt="${esc(m.titulo)} · versión 1">${versionesDe(m).length>1?`<button id="versionPrev" class="gallery-arrow gallery-prev" type="button" aria-label="Versión anterior">‹</button><button id="versionNext" class="gallery-arrow gallery-next" type="button" aria-label="Versión siguiente">›</button><span id="versionPosition" class="gallery-position">1 / ${versionesDe(m).length}</span>`:''}</div>
   ${versionesDe(m).length>1?`<div id="versionTabs" class="version-tabs" role="tablist" aria-label="Elegir versión">${versionesDe(m).map((image,i)=>`<button class="version-tab" type="button" role="tab" aria-selected="${i===0}" data-version="${i}"><img src="${esc(imgUrl(image))}" alt=""><span>Versión ${i+1}</span></button>`).join('')}</div>`:''}</section>
   <div><h2>${esc(m.titulo)}</h2><p class="muted detail-subtitle">${esc(m.cliente)} · ${fmtFecha(m.fecha)}</p></div>${m.notas?`<section class="thumbnail-notes"><h3>Notas del diseñador</h3><p>${esc(m.notas)}</p></section>`:''}${pagoHtml}<div class="actions">${!manager?'<button class="btn ghost" type="button" id="btnEditar">Editar miniatura</button>':''}<span class="spacer"></span><button class="btn ghost" type="button" data-cerrar>Cerrar</button></div>`;
  const galleryImages = versionesDe(m); let galleryIndex = 0;
  function mostrarVersion(index) {
    galleryIndex = (index + galleryImages.length) % galleryImages.length;
    $('#versionMain').src = imgUrl(galleryImages[galleryIndex]);
    $('#versionMain').alt = `${m.titulo} · versión ${galleryIndex+1}`;
    if ($('#versionPosition')) $('#versionPosition').textContent = `${galleryIndex+1} / ${galleryImages.length}`;
    $('#versionTabs')?.querySelectorAll('[data-version]').forEach(tab => tab.setAttribute('aria-selected', Number(tab.dataset.version) === galleryIndex ? 'true' : 'false'));
  }
  $('#versionTabs')?.addEventListener('click', e => {const tab=e.target.closest('[data-version]');if(tab)mostrarVersion(Number(tab.dataset.version));});
  $('#versionPrev')?.addEventListener('click', () => mostrarVersion(galleryIndex-1));
  $('#versionNext')?.addEventListener('click', () => mostrarVersion(galleryIndex+1));
  $('#versionGallery').addEventListener('keydown', e => {
    if (galleryImages.length > 1 && ['ArrowLeft','ArrowRight'].includes(e.key)) {e.preventDefault();mostrarVersion(galleryIndex+(e.key==='ArrowLeft'?-1:1));}
  });
  $('#dlgDetalle').showModal();
  $('#btnEditar')?.addEventListener('click', () => { $('#dlgDetalle').close(); abrirForm(m); });
  const paymentForm=$('#formPago');
  if(paymentForm){
   function preview(){const f=paymentForm.elements,auto=f.mode.value==='automatico';$('#manualFields').hidden=auto;f.monto.required=!auto;f.client_id.required=auto;f.etapa.required=auto;const c=clients.find(c=>c.id===f.client_id.value),percent=c?.[f.etapa.value.toLowerCase()];$('#autoPreview').hidden=!auto;$('#autoPreview').textContent=c?.base!=null&&percent!=null?`${money(c.base)} × ${percent}% = ${money(Math.round(c.base*percent)/100)}`:'Configura el precio del cliente y elige una etapa para asignar el monto.';}
   paymentForm.addEventListener('input',preview);preview();
   paymentForm.addEventListener('submit',async e=>{e.preventDefault();const f=paymentForm.elements,btn=paymentForm.querySelector('[type=submit]');btn.disabled=true;$('#pagoError').hidden=true;
    try{const auto=f.mode.value==='automatico';await api('/miniaturas/'+m.id+(auto?'/automatico':'/pago'),{method:'PUT',body:auto?{client_id:f.client_id.value,etapa:f.etapa.value,revision:p.revision??null}:{monto:+f.monto.value,fecha_pago:f.fecha_pago.value||null,nota:p.nota||null,revision:p.revision??null}});$('#dlgDetalle').close();await cargar();}
    catch(err){mostrarError('#pagoError',err.message);}finally{btn.disabled=false;}
   });
  }
  $('#btnConfirmarMini')?.addEventListener('click',async e=>{const btn=e.target;btn.disabled=true;try{await api('/pagos/confirmar',{method:'POST',body:{items:[{id:m.id,revision:p.revision}],confirmed:!p.pagado}});$('#dlgDetalle').close();await cargar();}catch(err){mostrarError('#confirmError',err.message);}finally{btn.disabled=false;}});

}

/* ---------- confirmación rápida ---------- */
function contarSeleccionadas() {
  const count = $('#quickList').querySelectorAll('input[name=miniatura]:checked:not(:disabled)').length;
  $('#btnQuickConfirmar').disabled = count === 0;
  $('#btnQuickConfirmar').textContent = `Confirmar seleccionadas (${count})`;
}
function pintarPagosRapidos() {
  const list = verLista;
  $('#quickPeriod').textContent = `${monthLabel(selectedMonth($('#fPeriodo').value, $('#fMes').value))} · ${list.length} miniaturas en el filtro actual`;
  $('#quickList').innerHTML = list.length ? list.map(m => {
    const p = pagoDe(m), own = miConfirmacion(p), disabled = p?.monto == null || own;
    return `<label class="quick-payment-item">
      <input type="checkbox" name="miniatura" value="${m.id}" ${own ? 'checked' : ''} ${disabled ? 'disabled' : ''}>
      <img src="${esc(imgUrl(m.imagen_path))}" alt="" loading="lazy">
      <span class="quick-payment-text"><b>${esc(m.titulo)}</b><small>${esc(m.cliente)} · ${p?.monto != null ? money(p.monto) : 'Sin monto'}</small><small>${estadoConfirmacion(p)}${versionesDe(m).length>1 ? ' · '+versionesDe(m).length+' versiones' : ''}</small></span>
    </label>`;
  }).join('') : '<p class="muted">No hay miniaturas en el filtro actual.</p>';
  $('#btnQuickTodas').disabled = !$('#quickList').querySelector('input:not(:disabled)');
  contarSeleccionadas();
}
$('#btnPagoRapido').addEventListener('click', async e => {
  const btn=e.target;btn.disabled=true;
  try {
    await cargar(); if (!user) return;
    $('#quickError').hidden=true; pintarPagosRapidos(); $('#dlgPagoRapido').showModal();
  } finally {btn.disabled=false;}
});
$('#quickList').addEventListener('change',contarSeleccionadas);
$('#btnQuickTodas').addEventListener('click', () => {
  const boxes=[...$('#quickList').querySelectorAll('input:not(:disabled)')];
  const select=boxes.some(b=>!b.checked); boxes.forEach(b=>b.checked=select); contarSeleccionadas();
});
$('#quickForm').addEventListener('submit', async e => {
  e.preventDefault(); const btn=$('#btnQuickConfirmar'); btn.disabled=true;
  $('#quickError').hidden=true; let completed=0;
  const ids=[...$('#quickList').querySelectorAll('input[name=miniatura]:checked:not(:disabled)')].map(b=>b.value);
  const selection=ids.map(id=>({id,revision:pagoDe(items.find(m=>m.id===id))?.revision}));
  $('#btnQuickTodas').disabled=true; $('#quickList').querySelectorAll('input').forEach(b=>b.disabled=true);
  try {
    for (let start=0;start<selection.length;start+=40) {
      const result=await api('/pagos/confirmar', {method:'POST',body:{items:selection.slice(start,start+40),confirmed:true}});
      completed+=result.count;
    }
    $('#dlgPagoRapido').close(); await cargar();
  } catch(error) {
    await cargar(); pintarPagosRapidos();
    mostrarError('#quickError',(completed ? `Se confirmaron ${completed} miniaturas. ` : '')+error.message);
  } finally {contarSeleccionadas();}
});
function actualizarAlVolver() {
  if (user && !document.hidden && !document.querySelector('dialog[open]')) {
    if (rol === 'encargado' && !$('#pricingScreen').hidden) return;
    if (rol === 'encargado' && !selectedDesigner) cargarDisenadores();
    else cargar();
  }
}
setInterval(actualizarAlVolver,15000);
window.addEventListener('focus',actualizarAlVolver);
document.addEventListener('visibilitychange',actualizarAlVolver);

/* ---------- formulario de miniatura (diseñador) ---------- */
const form = $('#form');
let draftVersions = [];
function limpiarVersiones() {
  draftVersions.forEach(v => {if(v.file)URL.revokeObjectURL(v.src);}); draftVersions = [];
}
function pintarVersiones() {
  $('#versionCount').textContent = `${draftVersions.length} / 10 versiones · La primera es la portada`;
  $('#versionPreviews').innerHTML = draftVersions.map((v,index)=>`<div class="version-preview"><div class="version-preview-image"><img src="${esc(v.src)}" alt="Versión ${index+1}"><span>${index===0 ? 'Portada · V1' : 'V'+(index+1)}</span></div><div class="version-preview-actions">${index>0 ? `<button type="button" class="btn ghost" data-cover="${index}">Usar de portada</button>` : ''}<button type="button" class="btn danger" data-remove-version="${index}" aria-label="Quitar versión ${index+1}">Quitar</button></div></div>`).join('');
}
function agregarVersiones(files) {
  if (draftVersions.length + files.length > 10) return mostrarError('#formError','Puedes guardar hasta 10 versiones por miniatura.');
  if (files.some(file => !file.type.startsWith('image/'))) return mostrarError('#formError','Selecciona únicamente imágenes.');
  if (files.some(file => file.size > 20*1024*1024)) return mostrarError('#formError','Cada imagen debe pesar menos de 20 MB.');
  $('#formError').hidden = true;
  draftVersions.push(...files.map(file => ({file,src:URL.createObjectURL(file)}))); pintarVersiones();
}
$('#versionPreviews').addEventListener('click', e => {
  const remove=e.target.closest('[data-remove-version]'), cover=e.target.closest('[data-cover]');
  if (remove) {const [version]=draftVersions.splice(Number(remove.dataset.removeVersion),1);if(version.file)URL.revokeObjectURL(version.src);pintarVersiones();}
  if (cover) {const [version]=draftVersions.splice(Number(cover.dataset.cover),1);draftVersions.unshift(version);pintarVersiones();}
});
$('#dlgForm').addEventListener('close', limpiarVersiones);
function abrirForm(m) {
  form.reset(); $('#formError').hidden = true;
  $('#formTitulo').textContent = m ? 'Editar miniatura' : 'Nueva miniatura';
  $('#btnBorrar').hidden = !m;
  form.elements.namedItem('id').value = m?.id ?? ''; form.elements.namedItem('imagen_path').value = m?.imagen_path ?? '';
  form.elements.namedItem('client_id').innerHTML=clientOptions(m?.client_id);const stage=form.querySelector('[name=etapa][value="'+(m?.etapa||'FULL')+'"]');if(stage)stage.checked=true; form.elements.namedItem('titulo').value = m?.titulo ?? '';
  form.elements.namedItem('fecha').value = m?.fecha ?? localDateKey();
  form.elements.namedItem('notas').value=m?.notas??'';
  limpiarVersiones();
  draftVersions = m ? versionesDe(m).map(id=>({id,src:imgUrl(id)})) : [];
  pintarVersiones();
  $('#dlgForm').showModal();
}
$('#btnNueva').addEventListener('click', async () => {try{await cargarClientes();abrirForm(null);}catch(err){alert(err.message);}});
form.elements.namedItem('imagen').addEventListener('change', e => {agregarVersiones([...e.target.files]);e.target.value='';});
$('#dlgForm').addEventListener('paste', e => {
  const files = [...(e.clipboardData?.files || [])].filter(x => x.type.startsWith('image/'));
  if (!files.length) return;
  e.preventDefault(); agregarVersiones(files);
});

form.addEventListener('submit', async e => {
  e.preventDefault();
  const btn = form.querySelector('[type=submit]'); btn.disabled = true; $('#formError').hidden = true;
  try {
    if (!draftVersions.length) throw new Error('Agrega al menos una imagen de la miniatura.');
    const pending = [...draftVersions];
    const row = {
      client_id: form.elements.namedItem('client_id').value, etapa:form.elements.namedItem('etapa').value,
      titulo: form.elements.namedItem('titulo').value.trim(), fecha: form.elements.namedItem('fecha').value,
      notas: form.elements.namedItem('notas').value.trim()||null
    };
    const body = new FormData(); let uploadIndex = 0; row.versiones = [];
    for (const version of pending) {
      if (version.file) {
        row.versiones.push('new:'+uploadIndex++);
        body.append('imagenes', await optimizarImagen(version.file), 'version.webp');
      } else row.versiones.push(version.id);
    }
    body.set('datos', JSON.stringify(row));
    const id = form.elements.namedItem('id').value;
    await api('/miniaturas' + (id ? '/' + id : ''), {method:id?'PUT':'POST', body});
    $('#dlgForm').close(); await cargar();
  } catch (err) { mostrarError('#formError', err.message || 'No se pudo guardar.'); }
  btn.disabled = false;
});

$('#btnBorrar').addEventListener('click', async () => {
  if (!confirm('¿Eliminar esta miniatura y su pago? No se puede deshacer.')) return;
  const btn = $('#btnBorrar'); btn.disabled = true;
  try {
    await api('/miniaturas/' + form.elements.namedItem('id').value, {method:'DELETE', body:{}});
    $('#dlgForm').close(); await cargar();
  } catch (error) { mostrarError('#formError', error.message); }
  finally { btn.disabled = false; }
});

/* ---------- varios ---------- */
document.addEventListener('click', e => { if (e.target.closest('[data-cerrar]')) e.target.closest('dialog').close(); });
$('#btnCsv').addEventListener('click', () => {
  const cab = ['Fecha', 'Cliente', 'Título', 'Etapa', 'Monto MXN', 'Estado', 'Fecha de pago'];
  const cel = v => { let value=String(v ?? ''); if (/^[=+@\t\r-]/.test(value)) value="'"+value; return `"${value.replace(/"/g, '""')}"`; };
  const filas = verLista.map(m => { const p = pagoDe(m) || {};
    return [m.fecha, m.cliente, m.titulo, m.etapa, p.monto, ETIQ[estado(m)], p.fecha_pago].map(cel).join(','); });
  const blob = new Blob(['\ufeff' + [cab.map(cel).join(','), ...filas].join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'miniaturas.csv' });
  a.click(); URL.revokeObjectURL(a.href);
});

async function optimizarImagen(file) {
  if (file.size > 20 * 1024 * 1024) throw new Error('Usa una imagen de menos de 20 MB.');
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error('No se pudo leer la imagen. Usa PNG, JPG o WebP.'); }
  try {
    const scale = Math.min(1, 1280 / bitmap.width, 1280 / bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.92, 0.85, 0.75, 0.6, 0.45]) {
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', quality));
      if (blob && blob.size <= 700000) return blob;
    }
    throw new Error('La imagen sigue pesando demasiado. Usa una versión más pequeña.');
  } finally { bitmap.close(); }
}

iniciar();


