import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const EXPORT_URL='https://thumbnail-tracker.ray-ofici4l.workers.dev/api/integrations/github/export';
const REPOSITORY='nicoovargas/Thumbnail-Tracker-Datos';
const md=value=>String(value??'—').replace(/[\r\n]+/g,' ').replace(/\|/g,'\\|').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const amount=n=>n==null?'Sin precio':Number(n).toLocaleString('es-MX',{style:'currency',currency:'MXN'});
const stage=m=>m.etapa==='MEDIAS'?'A MEDIAS':m.etapa||'Sin etapa';

export function reports(snapshot){
 if(snapshot.schema_version!==1||snapshot.moneda!=='MXN'||!Array.isArray(snapshot.miniaturas)||!Array.isArray(snapshot.clientes)||!Number.isFinite(Date.parse(snapshot.actualizado_at)))throw Error('Formato de exportación inválido.');
 const groups=new Map();
 for(const m of snapshot.miniaturas){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(m.fecha)||typeof m.disenador!=='string'||(m.monto!=null&&(!Number.isFinite(m.monto)||m.monto<0)))throw Error('Registro de exportación inválido.');
  const key=JSON.stringify([m.fecha.slice(0,7),m.disenador]);
  const g=groups.get(key)||{mes:m.fecha.slice(0,7),disenador:m.disenador,total:0,sinprecio:0,asignado:0,pagado:0,pendiente:0};
  g.total++;
  if(m.monto==null)g.sinprecio++;
  else{const cents=Math.round(m.monto*100);g.asignado+=cents;if(m.pagado&&m.confirmado_disenador_at)g.pagado+=cents;else g.pendiente+=cents;}
  groups.set(key,g);
 }
 const summary=[
  '# Resumen de miniaturas y pagos',
  '',`Última consulta a la página: **${snapshot.actualizado_at}** (UTC). Zona de trabajo: **America/Cancun**.`,
  '',`Registros: **${snapshot.miniaturas.length} miniaturas**. Todos los importes son MXN.`,
  '','> Copia de consulta: comprueba la fecha de actualización antes de responder. Las versiones no cuentan como minis adicionales. Los meses se determinan por la fecha de la miniatura.',
  '', '## Por mes y diseñador','',
  '| Mes | Diseñador | Minis | Sin precio | Asignado | Recibido | Pendiente |',
  '| --- | --- | ---: | ---: | ---: | ---: | ---: |',
  ...[...groups.values()].sort((a,b)=>b.mes.localeCompare(a.mes)||a.disenador.localeCompare(b.disenador)).map(g=>`| ${g.mes} | ${md(g.disenador)} | ${g.total} | ${g.sinprecio} | ${amount(g.asignado/100)} | ${amount(g.pagado/100)} | ${amount(g.pendiente/100)} |`),
  '', '## Precios por cliente','',
  '| Cliente | Base MXN | SKETCH | IMAGEN | A MEDIAS | FULL |',
  '| --- | ---: | ---: | ---: | ---: | ---: |',
  ...snapshot.clientes.map(c=>`| ${md(c.nombre)} | ${amount(c.base)} | ${['sketch','imagen','medias','full'].map(k=>c[k]==null?'Sin configurar':c[k]+'%').join(' | ')} |`),
  '', 'Los porcentajes son totales por etapa; no se suman. Sin precio es distinto de $0. Solo el diseñador confirma haber recibido el pago. Los importes históricos o manuales pueden diferir de la tarifa actual.',
  '', 'El detalle completo y las notas están en [datos.json](datos.json).'
 ].join('\n')+'\n';
 const register=[
  '# Registro de miniaturas','',`Actualizado: ${snapshot.actualizado_at}. Importes en MXN.`,
  '', '| Fecha | Diseñador | Cliente | Título | Proceso | Versiones | Monto | Pago | ID |',
  '| --- | --- | --- | --- | --- | ---: | ---: | --- | --- |',
  ...snapshot.miniaturas.map(m=>`| ${[m.fecha,m.disenador,m.cliente,m.titulo,stage(m),m.versiones,amount(m.monto),m.monto==null?'Sin precio':m.pagado&&m.confirmado_disenador_at?'Recibido':'Pendiente',m.id].map(md).join(' | ')} |`)
 ].join('\n')+'\n';
 return {'datos.json':JSON.stringify(snapshot,null,2)+'\n','resumen.md':summary,'miniaturas.md':register};
}

export async function synchronize({env=process.env,fetcher=fetch,write=writeFile,directory='.'}={}){
 if(env.GITHUB_REPOSITORY!==REPOSITORY||!env.GITHUB_TOKEN)throw Error('Falta configurar el repositorio privado o su token temporal de Actions.');
 // Check the real visibility before asking Cloudflare for any records.
 const meta=await fetcher('https://api.github.com/repos/'+REPOSITORY,{headers:{Authorization:'Bearer '+env.GITHUB_TOKEN,Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(30000),redirect:'error'});
 if(!meta.ok)throw Error('No se pudo verificar la privacidad del repositorio (HTTP '+meta.status+').');
 const repository=await meta.json();
 if(repository.private!==true||repository.full_name!==REPOSITORY)throw Error('La sincronización requiere el repositorio privado autorizado.');
 const response=await fetcher(EXPORT_URL,{headers:{Authorization:'Bearer '+env.GITHUB_TOKEN},signal:AbortSignal.timeout(30000),redirect:'error'});
 if(!response.ok){
  const error=await response.json().catch(()=>({}));
  const known=['Credencial temporal de exportación inválida.','GitHub rechazó el acceso temporal al repositorio.','El repositorio de datos debe ser privado.'];
  throw Error('No se pudo consultar la exportación (HTTP '+response.status+'). '+(known.includes(error.error)?error.error+' ':'')+'Se conserva la copia anterior.');
 }
 const files=reports(await response.json());
 await mkdir(directory,{recursive:true});
 for(const [name,body]of Object.entries(files))await write(directory+'/'+name,body,'utf8');
 return Object.keys(files);
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{await synchronize();console.log('Copia privada y resúmenes actualizados.');}
 catch(error){console.error(error.message);process.exitCode=1;}
}
