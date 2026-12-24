import { assets } from './build/assets.mjs';

const enc = new TextEncoder();
const SESSION_SECONDS = 30 * 86400;
const COOKIE = '__Host-thumbnail_session';
const ITERATIONS = 100000;
const IMAGE_LIMIT = 700000;
const MAX_VERSIONS = 10;
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
const unhex = str => Uint8Array.from(str.match(/../g) || [], b => parseInt(b, 16));
const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const digest = async value => hex(await crypto.subtle.digest('SHA-256', enc.encode(value)));
function fail(status, message) { throw Object.assign(new Error(message), {status}); }
function json(data, status = 200, headers = {}) {
 return Response.json(data, {status, headers:{'Cache-Control':'no-store', ...headers}});
}
function publicUser(u) { return {id:u.id, username:u.username, nombre:u.nombre, rol:u.rol, is_admin:!!u.is_admin, avatar_version:u.avatar_version || null}; }
function cookie(token, age = SESSION_SECONDS) { return `${COOKIE}=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${age}`; }
async function limited(env, request, suffix) {
 const ip = request.headers.get('CF-Connecting-IP') || 'local';
 if (!(await env.LOGIN_LIMIT.limit({key:`${suffix}:${ip}`})).success) fail(429, 'Demasiados intentos. Espera un minuto.');
}
async function passwordHash(password, salt, env, iterations = ITERATIONS) {
 // Pepper kept as a Worker secret, outside the database and repository.
 const pepper = await crypto.subtle.importKey('raw', enc.encode(env.AUTH_PEPPER), {name:'HMAC',hash:'SHA-256'}, false, ['sign']);
 const input = await crypto.subtle.sign('HMAC', pepper, enc.encode(password));
 const key = await crypto.subtle.importKey('raw', input, 'PBKDF2', false, ['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2', hash:'SHA-256', salt:unhex(salt), iterations}, key, 256));
}
function text(value, label, max, required = false) {
 if (value == null && !required) return null;
 if (typeof value !== 'string') fail(400, `${label} no es válido.`);
 const result = value.trim();
 if ((required && !result) || result.length > max) fail(400, `${label} no es válido (máximo ${max} caracteres).`);
 return result || null;
}
async function bodyJson(request) {
 const bytes = await boundedBody(request, 20000);
 try { const value=JSON.parse(new TextDecoder().decode(bytes)); if (!value || typeof value!=='object' || Array.isArray(value)) fail(400,'Solicitud inválida.'); return value; } catch { fail(400, 'Solicitud inválida.'); }
}
async function boundedBody(request, max) {
 if (Number(request.headers.get('Content-Length')) > max) fail(413, 'El archivo es demasiado grande.');
 const reader = request.body?.getReader();
 if (!reader) return new Uint8Array();
 const chunks = []; let total = 0;
 while (true) {
  const {done, value} = await reader.read(); if (done) break;
  total += value.length;
  if (total > max) { await reader.cancel(); fail(413, 'El archivo es demasiado grande.'); }
  chunks.push(value);
 }
 const result = new Uint8Array(total); let offset = 0;
 for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.length; }
 return result;
}
async function session(env, request) {
 const token = request.headers.get('Cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);
 if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
 return env.DB.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?').bind(await digest(token), Math.floor(Date.now()/1000)).first();
}
async function newSession(env, u) {
 const token = randomToken(), now = Math.floor(Date.now()/1000);
 await env.DB.batch([
  env.DB.prepare('DELETE FROM sessions WHERE expires_at<=?').bind(now),
  env.DB.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').bind(await digest(token), u.id, now+SESSION_SECONDS)
 ]);
 return json({user:publicUser(u)}, 200, {'Set-Cookie':cookie(token)});
}
function requireRole(u, role) { if (u.rol !== role) fail(403, 'Tu rol no permite realizar esta acción.'); }
function date(value, label, required = false) {
 const result = text(value, label, 10, required);
 if (result && (!/^\d{4}-\d{2}-\d{2}$/.test(result) || !Number.isFinite(Date.parse(result+'T00:00:00Z')) || new Date(result+'T00:00:00Z').toISOString().slice(0,10)!==result)) fail(400, `${label} no es válida.`);
 return result;
}
function integer(value, label) {
 if (value == null || value === '') return null;
 if (!Number.isSafeInteger(value) || value < 0 || value > 10000000) fail(400, `${label} no es válido.`);
 return value;
}
function imageMime(bytes) {
 if (bytes[0]===0xff && bytes[1]===0xd8 && bytes[2]===0xff) return 'image/jpeg';
 if (bytes.slice(0,8).join(',')==='137,80,78,71,13,10,26,10') return 'image/png';
 if (new TextDecoder().decode(bytes.slice(0,4))==='RIFF' && new TextDecoder().decode(bytes.slice(8,12))==='WEBP') return 'image/webp';
 fail(400, 'Usa una imagen PNG, JPG o WebP.');
}
function recalculate(env,filter,params=[],onlyPending=false,force=false) {
 const changed='pagos.monto IS NOT excluded.monto';
 return env.DB.prepare(`INSERT INTO pagos(miniatura_id,monto,pagado,fecha_pago,nota,updated_at,revision,origen)
  SELECT m.id,ROUND(c.base * CASE m.etapa WHEN 'SKETCH' THEN c.sketch WHEN 'IMAGEN' THEN c.imagen WHEN 'MEDIAS' THEN c.medias WHEN 'FULL' THEN c.full END / 100.0,2),0,NULL,NULL,strftime('%Y-%m-%dT%H:%M:%fZ','now'),1,'automatico'
  FROM miniaturas m LEFT JOIN client_prices c ON c.id=m.client_id WHERE (${filter}) AND m.etapa IS NOT NULL
   AND ((c.base IS NOT NULL AND CASE m.etapa WHEN 'SKETCH' THEN c.sketch WHEN 'IMAGEN' THEN c.imagen WHEN 'MEDIAS' THEN c.medias WHEN 'FULL' THEN c.full END IS NOT NULL) OR EXISTS(SELECT 1 FROM pagos p WHERE p.miniatura_id=m.id))
  ON CONFLICT(miniatura_id) DO UPDATE SET monto=excluded.monto,origen='automatico',
   confirmado_disenador_at=CASE WHEN ${changed} THEN NULL ELSE pagos.confirmado_disenador_at END,
   confirmado_encargado_at=CASE WHEN ${changed} THEN NULL ELSE pagos.confirmado_encargado_at END,
   pagado=CASE WHEN ${changed} THEN 0 ELSE pagos.pagado END,
   revision=CASE WHEN ${changed} OR pagos.origen<>'automatico' THEN pagos.revision+1 ELSE pagos.revision END,
   updated_at=CASE WHEN ${changed} OR pagos.origen<>'automatico' THEN excluded.updated_at ELSE pagos.updated_at END
  WHERE ${force?'1':"pagos.origen='automatico'"} ${onlyPending?'AND pagos.confirmado_disenador_at IS NULL':''}`).bind(...params);
}
async function saveThumbnail(request, env, u, id) {
 requireRole(u, 'disenador');
 const old = id ? await env.DB.prepare('SELECT * FROM miniaturas WHERE id=? AND user_id=?').bind(id,u.id).first() : null;
 if (id && !old) fail(404, 'La miniatura no existe.');
 const bytes = await boundedBody(request, MAX_VERSIONS*IMAGE_LIMIT+50000);
 const form = await new Response(bytes, {headers:{'Content-Type':request.headers.get('Content-Type') || ''}}).formData().catch(()=>fail(400, 'Formulario inválido.'));
 let data; try { data=JSON.parse(form.get('datos')); if(!data || typeof data!=='object' || Array.isArray(data)) fail(400,'Datos inválidos.'); } catch { fail(400, 'Datos inválidos.'); }
 const clientId=text(data.client_id,'Cliente',36,true);
 const client=await env.DB.prepare('SELECT id,nombre FROM client_prices WHERE id=?').bind(clientId).first();
 if (!client) fail(400,'Selecciona un cliente de la lista.');
 if (!['SKETCH','IMAGEN','MEDIAS','FULL'].includes(data.etapa)) fail(400,'Elige SKETCH, IMAGEN, A MEDIAS o FULL.');
 const values = [client.nombre,text(data.titulo,'Título',250,true),date(data.fecha,'Fecha',true),client.id,data.etapa,text(data.notas===undefined?old?.notas:data.notas,'Notas',5000)];
 const oldImages=old ? (await env.DB.prepare('SELECT imagen_id FROM miniatura_imagenes WHERE miniatura_id=? ORDER BY orden').bind(id).all()).results.map(r=>r.imagen_id) : [];
 if (old && !oldImages.length) oldImages.push(old.imagen_path);
 const legacyFile=form.get('imagen');
 const files=form.getAll('imagenes');
 if (legacyFile && typeof legacyFile!=='string' && legacyFile.size) {
  if (files.length) fail(400,'Usa un solo formato para las imágenes.');
  files.push(legacyFile);
 }
 if (files.length>MAX_VERSIONS) fail(400,'Puedes guardar hasta 10 versiones por miniatura.');
 let requested=data.versiones;
 if (requested===undefined) {
  if (legacyFile && files.length) requested=['new:0',...oldImages.slice(1)];
  else requested=[...oldImages,...files.map((_,i)=>'new:'+i)];
 }
 if (!Array.isArray(requested) || !requested.length || requested.length>MAX_VERSIONS || new Set(requested).size!==requested.length) fail(400,'Agrega entre 1 y 10 imágenes distintas a la miniatura.');
 const uploaded=new Map(); const statements=[];
 for (let index=0;index<files.length;index++) {
  const file=files[index];
  if (typeof file==='string' || !file.size) fail(400,'Archivo de imagen inválido.');
  if (file.size>IMAGE_LIMIT) fail(413,'Cada imagen optimizada debe pesar menos de 700 KB.');
  const data=new Uint8Array(await file.arrayBuffer()),mime=imageMime(data),imageId=crypto.randomUUID();
  uploaded.set('new:'+index,imageId);
  statements.push(env.DB.prepare('INSERT INTO images(id,mime,data) VALUES(?,?,?)').bind(imageId,mime,data));
 }
 const referencedUploads=new Set();
 const finalImages=requested.map(ref=>{
  if (typeof ref!=='string') fail(400,'Lista de versiones inválida.');
  if (uploaded.has(ref)) {referencedUploads.add(ref);return uploaded.get(ref);}
  if (!oldImages.includes(ref)) fail(400,'Solo puedes conservar imágenes de esta miniatura.');
  return ref;
 });
 if (referencedUploads.size!==files.length) fail(400,'Hay imágenes nuevas sin asignar a una versión.');
 const imageId=finalImages[0],itemId=id || crypto.randomUUID();
 statements.push(old
  ? env.DB.prepare('UPDATE miniaturas SET cliente=?,titulo=?,fecha=?,client_id=?,etapa=?,notas=?,imagen_path=? WHERE id=?').bind(...values,imageId,itemId)
  : env.DB.prepare('INSERT INTO miniaturas(cliente,titulo,fecha,client_id,etapa,notas,imagen_path,id,user_id) VALUES(?,?,?,?,?,?,?,?,?)').bind(...values,imageId,itemId,u.id));
 if (old) statements.push(env.DB.prepare('DELETE FROM miniatura_imagenes WHERE miniatura_id=?').bind(itemId));
 finalImages.forEach((imageId,index)=>statements.push(env.DB.prepare('INSERT INTO miniatura_imagenes(miniatura_id,imagen_id,orden) VALUES(?,?,?)').bind(itemId,imageId,index)));
 for (const removed of oldImages.filter(imageId=>!finalImages.includes(imageId))) {
  statements.push(env.DB.prepare('DELETE FROM images WHERE id=? AND NOT EXISTS(SELECT 1 FROM miniaturas WHERE imagen_path=?) AND NOT EXISTS(SELECT 1 FROM miniatura_imagenes WHERE imagen_id=?)').bind(removed,removed,removed));
 }
 if(!old || old.client_id!==client.id || old.etapa!==data.etapa) statements.push(recalculate(env,'m.id=?',[itemId]));
 await env.DB.batch(statements);
 return json({id:itemId}, old?200:201);
}
async function api(request, env) {
 const url=new URL(request.url), path=url.pathname, method=request.method;
 // JSON/multipart requests are same-origin only. No credentialed cross-site API.
 if (!['GET','HEAD'].includes(method)) {
  if (request.headers.get('Origin')!==url.origin) fail(403,'Solicitud de otro sitio bloqueada.');
  if (!/^(application\/json|multipart\/form-data)(;|$)/i.test(request.headers.get('Content-Type')||'')) fail(415,'Formato de solicitud inválido.');
 }
 if (path==='/api/health' && method==='GET') {await env.DB.prepare('SELECT 1').first();return json({ok:true});}
 if (path==='/api/integrations/github/export' && method==='GET') {
  const token=request.headers.get('Authorization')?.match(/^Bearer (\S{20,8192})$/)?.[1];
  if (!token) fail(401,'Credencial temporal de exportación inválida.');
  // GitHub Actions supplies its own short-lived repository token. No permanent export key.
  const access=await fetch('https://api.github.com/repos/nicoovargas/Thumbnail-Tracker-Datos',{
   headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','User-Agent':'Thumbnail-Tracker-Export'},
   signal:AbortSignal.timeout(10000),redirect:'manual'
  });
  if (!access.ok) fail(401,'GitHub rechazó el acceso temporal al repositorio.');
  const repository=await access.json();
  if (repository.id!==1509402355||repository.full_name!=='nicoovargas/Thumbnail-Tracker-Datos'||repository.private!==true) fail(403,'El repositorio de datos debe ser privado.');
  // One read transaction. Explicit columns exclude authentication, image and session data.
  const [minis,prices]=await env.DB.batch([
   env.DB.prepare(`SELECT m.id,u.username AS disenador,u.nombre AS disenador_nombre,m.client_id AS cliente_id,m.cliente,m.titulo,m.fecha,m.etapa,m.notas,
    (SELECT COUNT(*) FROM miniatura_imagenes v WHERE v.miniatura_id=m.id) AS versiones,
    p.monto,p.fecha_pago,p.confirmado_disenador_at,p.nota AS nota_pago,p.origen AS origen_precio,p.revision AS revision_pago
    FROM miniaturas m JOIN users u ON u.id=m.user_id LEFT JOIN pagos p ON p.miniatura_id=m.id
    ORDER BY m.fecha DESC,u.username,m.id LIMIT 10001`),
   env.DB.prepare('SELECT id,nombre,base,sketch,imagen,medias,full,revision,updated_at FROM client_prices ORDER BY nombre COLLATE NOCASE')
  ]);
  if (minis.results.length>10000) fail(413,'La exportación supera el límite de registros.');
  const miniaturas=minis.results.map(m=>({...m,versiones:Math.max(1,m.versiones),pagado:m.monto!=null&&!!m.confirmado_disenador_at,
   estado_pago:m.monto==null?'sin_precio':m.confirmado_disenador_at?'pagado':'pendiente'}));
  return json({schema_version:1,actualizado_at:new Date().toISOString(),moneda:'MXN',zona_horaria:'America/Cancun',fuente:url.origin,clientes:prices.results,miniaturas},200,{'Cache-Control':'private, no-store'});
 }
 if (path==='/api/session' && method==='GET') {
  const u=await session(env,request);
  return json({user:u?publicUser(u):null});
 }
 if (path==='/api/login' && method==='POST') {
  await limited(env,request,'login'); const body=await bodyJson(request);
  const username=typeof body.username==='string'?body.username.trim().toLowerCase():'';
  if (!/^[a-z0-9_]{3,32}$/.test(username) || typeof body.password!=='string' || body.password.length>128) fail(401,'Usuario o contraseña incorrectos.');
  const u=await env.DB.prepare('SELECT * FROM users WHERE username=?').bind(username).first(), now=Math.floor(Date.now()/1000);
  if (u && u.locked_until>now) fail(429,'Demasiados intentos. Espera 15 minutos.');
  const candidate=await passwordHash(body.password,u?.salt||'0'.repeat(64),env,u?.iterations||ITERATIONS);
  if (!u || !crypto.subtle.timingSafeEqual(unhex(candidate),unhex(u.password_hash))) {
   if (u) await env.DB.prepare('UPDATE users SET failed_attempts=failed_attempts+1,locked_until=CASE WHEN failed_attempts>=9 THEN ? ELSE 0 END WHERE id=?').bind(now+900,u.id).run();
   fail(401,'Usuario o contraseña incorrectos.');
  }
  await env.DB.prepare('UPDATE users SET failed_attempts=0,locked_until=0 WHERE id=?').bind(u.id).run();
  return newSession(env,u);
 }
 const u=await session(env,request); if (!u) fail(401,'Inicia sesión para continuar.');
 if (path==='/api/logout' && method==='POST') {
  const token=request.headers.get('Cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await digest(token)).run();
  return json({ok:true},200,{'Set-Cookie':cookie('',0)});
 }
 if (path==='/api/password' && method==='POST') {
  await limited(env,request,'password'); const body=await bodyJson(request);
  if (typeof body.current!=='string' || body.current.length>128 || typeof body.password!=='string' || body.password.length<12 || body.password.length>128) fail(400,'La contraseña nueva debe tener entre 12 y 128 caracteres.');
  if (!crypto.subtle.timingSafeEqual(unhex(await passwordHash(body.current,u.salt,env,u.iterations)),unhex(u.password_hash))) fail(403,'La contraseña actual no coincide.');
  const salt=randomToken(), hash=await passwordHash(body.password,salt,env);
  await env.DB.batch([
   env.DB.prepare('UPDATE users SET password_hash=?,salt=?,iterations=? WHERE id=?').bind(hash,salt,ITERATIONS,u.id),
   env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(u.id)
  ]);
  return newSession(env,u);
 }
 if (path==='/api/designers' && method==='GET') {
  const query="SELECT id,username,nombre,rol,is_admin,avatar_version FROM users WHERE rol='disenador'";
  const rows=u.rol==='encargado'
   ? (await env.DB.prepare(query+' ORDER BY created_at,id').all()).results
   : (await env.DB.prepare(query+' AND id=?').bind(u.id).all()).results;
  if(u.rol!=='encargado')return json({designers:rows.map(publicUser)});
  const stats=(await env.DB.prepare("SELECT m.user_id,COUNT(*) AS total,SUM(CASE WHEN p.monto IS NULL THEN 1 ELSE 0 END) AS sinprecio,SUM(CASE WHEN p.confirmado_disenador_at IS NULL THEN COALESCE(p.monto,0) ELSE 0 END) AS pendiente FROM miniaturas m LEFT JOIN pagos p ON p.miniatura_id=m.id GROUP BY m.user_id").all()).results;
  return json({designers:rows.map(r=>({...publicUser(r),stats:stats.find(s=>s.user_id===r.id)||{total:0,sinprecio:0,pendiente:0}}))});
 }
 if (path==='/api/designers' && method==='POST') {
  if (!u.is_admin) fail(403,'Solo el administrador puede crear cuentas de diseñador.');
  await limited(env,request,'create-designer'); const b=await bodyJson(request);
  const username=text(b.username,'Usuario',32,true).toLowerCase();
  if (!/^[a-z0-9_]{3,32}$/.test(username)) fail(400,'Usa entre 3 y 32 letras, números o guion bajo para el usuario.');
  if (typeof b.password!=='string' || b.password.length<12 || b.password.length>128) fail(400,'La contraseña debe tener entre 12 y 128 caracteres.');
  const nombre=text(b.nombre || username,'Nombre',80,true);
  if (await env.DB.prepare('SELECT id FROM users WHERE username=?').bind(username).first()) fail(409,'Ese usuario ya existe.');
  const id=crypto.randomUUID(),salt=randomToken(),hash=await passwordHash(b.password,salt,env);
  await env.DB.prepare("INSERT INTO users(id,username,nombre,rol,is_admin,password_hash,salt) VALUES(?,?,?,'disenador',0,?,?)").bind(id,username,nombre,hash,salt).run();
  return json({user:publicUser({id,username,nombre,rol:'disenador',is_admin:0})},201);
 }
 if (path==='/api/profile/photo' && method==='PUT') {
  const bytes=await boundedBody(request,270000);
  const form=await new Response(bytes,{headers:{'Content-Type':request.headers.get('Content-Type') || ''}}).formData().catch(()=>fail(400,'Formulario inválido.'));
  const file=form.get('photo');
  if (!file || typeof file==='string' || !file.size) fail(400,'Selecciona una foto de perfil.');
  if (file.size>250000) fail(413,'La foto optimizada debe pesar menos de 250 KB.');
  const data=new Uint8Array(await file.arrayBuffer()),mime=imageMime(data),version=crypto.randomUUID();
  await env.DB.batch([
   env.DB.prepare('INSERT INTO profile_photos(user_id,mime,data) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET mime=excluded.mime,data=excluded.data').bind(u.id,mime,data),
   env.DB.prepare('UPDATE users SET avatar_version=? WHERE id=?').bind(version,u.id)
  ]);
  return json({user:publicUser({...u,avatar_version:version})});
 }
 const avatar=path.match(/^\/api\/avatars\/([a-f0-9-]{36})$/);
 if (avatar && ['GET','HEAD'].includes(method)) {
  const target=avatar[1];
  if (u.rol!=='encargado' && target!==u.id) fail(404,'Foto no encontrada.');
  const row=await env.DB.prepare('SELECT mime,data FROM profile_photos WHERE user_id=?').bind(target).first();
  if (!row) fail(404,'Foto no encontrada.');
  return new Response(method==='HEAD'?null:new Uint8Array(row.data),{headers:{'Content-Type':row.mime,'Cache-Control':'private, no-store','Content-Disposition':'inline'}});
 }
 if (path==='/api/clients' && method==='GET') {
  const columns=u.rol==='encargado'?'*':'id,nombre';
  return json({clients:(await env.DB.prepare('SELECT '+columns+' FROM client_prices ORDER BY nombre COLLATE NOCASE').all()).results});
 }
 if (path==='/api/clients' && method==='POST') {
  const b=await bodyJson(request),nombre=text(b.nombre,'Nombre',120,true).replace(/\s+/g,' '),id=crypto.randomUUID();
  const inserted=await env.DB.prepare('INSERT INTO client_prices(id,nombre) VALUES(?,?) ON CONFLICT(nombre) DO NOTHING').bind(id,nombre).run();
  const client=await env.DB.prepare('SELECT id,nombre FROM client_prices WHERE nombre=? COLLATE NOCASE').bind(nombre).first();
  return json({...client,created:!!inserted.meta.changes},inserted.meta.changes?201:200);
 }
 const tariff=path.match(/^\/api\/clients\/([a-f0-9-]{36})$/);
 if (tariff && method==='PUT') {
  requireRole(u,'encargado');const b=await bodyJson(request);
  for(const k of ['base','sketch','imagen','medias','full']) {
   if(k==='medias' && b[k]===undefined)continue;
   if(b[k]!==null && (typeof b[k]!=='number'||!Number.isFinite(b[k])||b[k]<0||b[k]>(k==='base'?999999999:100))) fail(400,'Precio o porcentaje inválido.');
  }
  if(!Number.isSafeInteger(b.revision)||b.revision<1) fail(400,'Versión de tarifa inválida.');
  // Batch is atomic: stale writes abort before any pending mini is recalculated.
  const r=await env.DB.batch([
   env.DB.prepare('UPDATE client_prices SET base=?,sketch=?,imagen=?,medias=CASE WHEN ?=1 THEN ? ELSE medias END,full=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?').bind(b.base,b.sketch,b.imagen,b.medias===undefined?0:1,b.medias??null,b.full,new Date().toISOString(),tariff[1],b.revision),
   recalculate(env,'m.client_id=? AND EXISTS(SELECT 1 FROM client_prices c WHERE c.id=m.client_id AND c.revision=?)',[tariff[1],b.revision+1],true)
  ]);
  if(!r[0].meta.changes) fail(409,'La tarifa cambió. Abre el cliente nuevamente.');
  return json({ok:true});
 }
 const automatic=path.match(/^\/api\/miniaturas\/([a-f0-9-]{36})\/automatico$/);
 if(automatic && method==='PUT') {
  requireRole(u,'encargado');const b=await bodyJson(request);
  const m=await env.DB.prepare('SELECT * FROM miniaturas WHERE id=?').bind(automatic[1]).first();
  if(!m)fail(404,'La miniatura no existe.');
  const client=await env.DB.prepare('SELECT id,nombre FROM client_prices WHERE id=?').bind(text(b.client_id,'Cliente',36,true)).first();
  if(!client || !['SKETCH','IMAGEN','MEDIAS','FULL'].includes(b.etapa))fail(400,'Selecciona cliente y etapa.');
  const p=await env.DB.prepare('SELECT * FROM pagos WHERE miniatura_id=?').bind(m.id).first();
  if((p?.revision??null)!==(b.revision??null))fail(409,'El pago cambió. Abre la miniatura nuevamente.');
  if(p?.origen==='automatico' && p.confirmado_disenador_at && m.client_id===client.id && m.etapa===b.etapa)return json({ok:true});
  // Both statements carry the current revision guard, so concurrent confirmations/edits are safe.
  const guard='((? IS NULL AND NOT EXISTS(SELECT 1 FROM pagos WHERE miniatura_id=?)) OR EXISTS(SELECT 1 FROM pagos WHERE miniatura_id=? AND revision=?))';
  const expected=b.revision??null;
  const result=await env.DB.batch([
   env.DB.prepare('UPDATE miniaturas SET client_id=?,cliente=?,etapa=? WHERE id=? AND '+guard).bind(client.id,client.nombre,b.etapa,m.id,expected,m.id,m.id,expected),
   recalculate(env,'m.id=? AND '+guard,[m.id,expected,m.id,m.id,expected],false,true)
  ]);
  if(!result[0].meta.changes)fail(409,'El pago cambió. Abre la miniatura nuevamente.');
  return json({ok:true});
 }
 if (path==='/api/miniaturas' && method==='GET') {
  const offset=Number(url.searchParams.get('offset')||0); if (!Number.isSafeInteger(offset)||offset<0) fail(400,'Página inválida.');
  let designerId=u.id;
  const requested=url.searchParams.get('designer_id');
  if (u.rol==='encargado') {
   if (!requested) return json({data:[],nextOffset:null,needsDesigner:true});
   if (!/^[a-f0-9-]{36}$/.test(requested) || !await env.DB.prepare("SELECT id FROM users WHERE id=? AND rol='disenador'").bind(requested).first()) fail(404,'Diseñador no encontrado.');
   designerId=requested;
  } else if (u.rol!=='disenador' || (requested && requested!==u.id)) fail(404,'Diseñador no encontrado.');
  const rows=(await env.DB.prepare('SELECT m.*,(SELECT json_group_array(imagen_id) FROM (SELECT imagen_id FROM miniatura_imagenes WHERE miniatura_id=m.id ORDER BY orden)) AS imagenes_json,p.monto,p.pagado,p.fecha_pago,p.nota,p.updated_at,p.confirmado_disenador_at,p.confirmado_encargado_at,p.revision,p.origen FROM miniaturas m LEFT JOIN pagos p ON p.miniatura_id=m.id WHERE m.user_id=? ORDER BY m.fecha DESC,m.created_at DESC,m.id LIMIT 201 OFFSET ?').bind(designerId,offset).all()).results;
  const more=rows.length>200; const data=rows.slice(0,200).map(row=>{
   const {monto,pagado,fecha_pago,nota,updated_at,confirmado_disenador_at,confirmado_encargado_at,revision,origen,imagenes_json,...m}=row;
   const imagenes=JSON.parse(imagenes_json || '[]');
   return {...m,imagenes:imagenes.length?imagenes:[m.imagen_path],pagos:updated_at?{monto,pagado:monto!=null && !!confirmado_disenador_at,fecha_pago,nota,updated_at,confirmado_disenador_at,confirmado_encargado_at,revision,origen}:null};
  });
  return json({data,nextOffset:more?offset+200:null});
 }
 if (path==='/api/miniaturas' && method==='POST') return saveThumbnail(request,env,u,null);
 const item=path.match(/^\/api\/miniaturas\/([a-f0-9-]{36})$/);
 if (item && method==='PUT') return saveThumbnail(request,env,u,item[1]);
 if (item && method==='DELETE') {
  requireRole(u,'disenador'); const m=await env.DB.prepare('SELECT imagen_path FROM miniaturas WHERE id=? AND user_id=?').bind(item[1],u.id).first();
  if (!m) fail(404,'La miniatura no existe.');
  const linked=(await env.DB.prepare('SELECT imagen_id FROM miniatura_imagenes WHERE miniatura_id=?').bind(item[1]).all()).results.map(r=>r.imagen_id);
  const images=[...new Set([m.imagen_path,...linked])];
  await env.DB.batch([
   env.DB.prepare('DELETE FROM miniaturas WHERE id=?').bind(item[1]),
   ...images.map(imageId=>env.DB.prepare('DELETE FROM images WHERE id=? AND NOT EXISTS(SELECT 1 FROM miniaturas WHERE imagen_path=?) AND NOT EXISTS(SELECT 1 FROM miniatura_imagenes WHERE imagen_id=?)').bind(imageId,imageId,imageId))
  ]); return json({ok:true});
 }
 if (path==='/api/pagos/confirmar' && method==='POST') {
  requireRole(u,'disenador');
  const b=await bodyJson(request);
  if (!Array.isArray(b.items) || b.items.length<1 || b.items.length>40 || typeof b.confirmed!=='boolean') fail(400,'Selecciona entre 1 y 40 miniaturas.');
  const ids=new Set(); const params=[];
  for (const item of b.items) {
   if (!item || typeof item.id!=='string' || !/^[a-f0-9-]{36}$/.test(item.id) || !Number.isSafeInteger(item.revision) || item.revision<1 || ids.has(item.id)) fail(400,'Selección de pagos inválida.');
   ids.add(item.id); params.push(item.id,item.revision);
  }
  const own='confirmado_disenador_at';
  const values=b.items.map(()=>'(?,?)').join(','); const now=new Date().toISOString();
  // One statement validates every revision and applies the whole selection atomically.
  // Only the authenticated designer can acknowledge their own payment.
  const result=await env.DB.prepare(`WITH expected(id,version) AS (VALUES ${values})
   UPDATE pagos SET ${own}=CASE WHEN ?=1 THEN ? ELSE NULL END,
    pagado=CASE WHEN ?=1 AND monto IS NOT NULL THEN 1 ELSE 0 END,updated_at=?
   WHERE miniatura_id IN(SELECT id FROM expected) AND NOT EXISTS(
    SELECT 1 FROM expected e LEFT JOIN pagos p ON p.miniatura_id=e.id LEFT JOIN miniaturas m ON m.id=e.id
    WHERE p.revision IS NULL OR p.revision<>e.version OR p.monto IS NULL OR m.user_id IS NULL OR (?<>'encargado' AND m.user_id<>?)
   )`).bind(...params,b.confirmed?1:0,now,b.confirmed?1:0,now,u.rol,u.id).run();
  if (result.meta.changes!==b.items.length) fail(409,'Algún pago cambió o todavía no tiene monto. Actualiza la lista y vuelve a seleccionar.');
  return json({ok:true,count:b.items.length});
 }
 const pay=path.match(/^\/api\/miniaturas\/([a-f0-9-]{36})\/pago$/);
 if (pay && method==='PUT') {
  requireRole(u,'encargado');
  const b=await bodyJson(request);
  if (typeof b.monto!=='number' || !Number.isFinite(b.monto)||b.monto<0||b.monto>999999999) fail(400,'Monto inválido.');
  if (b.revision!=null && (!Number.isSafeInteger(b.revision)||b.revision<1)) fail(400,'Versión de pago inválida.');
  const fecha=date(b.fecha_pago,'Fecha de pago'), nota=text(b.nota,'Nota',5000);
  if (!await env.DB.prepare("SELECT id FROM miniaturas WHERE id=? AND (?='encargado' OR user_id=?)").bind(pay[1],u.rol,u.id).first()) fail(404,'La miniatura no existe.');
  const changed='pagos.monto IS NOT excluded.monto OR pagos.fecha_pago IS NOT excluded.fecha_pago';
  const result=await env.DB.prepare(`INSERT INTO pagos(miniatura_id,monto,pagado,fecha_pago,nota,updated_at)
   SELECT ?,?,0,?,?,? WHERE (? IS NULL AND NOT EXISTS(SELECT 1 FROM pagos WHERE miniatura_id=?))
    OR EXISTS(SELECT 1 FROM pagos WHERE miniatura_id=? AND revision=?)
   ON CONFLICT(miniatura_id) DO UPDATE SET origen='manual',monto=excluded.monto,fecha_pago=excluded.fecha_pago,nota=excluded.nota,updated_at=excluded.updated_at,
    confirmado_disenador_at=CASE WHEN ${changed} THEN NULL ELSE pagos.confirmado_disenador_at END,
    confirmado_encargado_at=CASE WHEN ${changed} THEN NULL ELSE pagos.confirmado_encargado_at END,
    pagado=CASE WHEN ${changed} THEN 0 ELSE pagos.pagado END,
    revision=CASE WHEN ${changed} THEN pagos.revision+1 ELSE pagos.revision END
   WHERE pagos.revision=?`).bind(pay[1],Math.round(b.monto*100)/100,fecha,nota,new Date().toISOString(),b.revision??null,pay[1],pay[1],b.revision??null,b.revision??null).run();
  if (!result.meta.changes) fail(409,'El pago cambió en la otra cuenta. Actualiza la miniatura antes de guardar.');
  return json({ok:true});
 }
 const image=path.match(/^\/api\/images\/([a-f0-9-]{36})$/);
 if (image && ['GET','HEAD'].includes(method)) {
  const row=await env.DB.prepare("SELECT i.mime,i.data FROM images i JOIN miniatura_imagenes v ON v.imagen_id=i.id JOIN miniaturas m ON m.id=v.miniatura_id WHERE i.id=? AND (?='encargado' OR m.user_id=?)").bind(image[1],u.rol,u.id).first(); if (!row) fail(404,'Imagen no encontrada.');
  return new Response(method==='HEAD'?null:new Uint8Array(row.data),{headers:{'Content-Type':row.mime,'Cache-Control':'private, no-store','Content-Disposition':'inline'}});
 }
 fail(404,'Ruta no encontrada.');
}
export default {
 async fetch(request, env) {
  const url=new URL(request.url); let response;
  try {
   if (url.pathname.startsWith('/api/')) response=await api(request,env);
   else {
    if (!['GET','HEAD'].includes(request.method)) fail(405,'Método no permitido.');
    const asset=assets[url.pathname==='/'?'/index.html':url.pathname];
    if (!asset) fail(404,'Página no encontrada.');
    response=new Response(request.method==='HEAD'?null:asset.body,{headers:{'Content-Type':asset.type,'Cache-Control':'no-cache'}});
   }
  } catch(error) {
   const status=error.status||500;
   if (status>=500) console.error(JSON.stringify({event:'request_failed',path:url.pathname,message:error.message}));
   response=json({error:status>=500?'Ocurrió un error al guardar o consultar. Intenta nuevamente.':error.message},status);
  }
  const headers=new Headers(response.headers);
  headers.set('X-Content-Type-Options','nosniff'); headers.set('Referrer-Policy','no-referrer');
  headers.set('X-Frame-Options','DENY');
  headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' blob: data:; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  return new Response(response.body,{status:response.status,headers});
 }
};


