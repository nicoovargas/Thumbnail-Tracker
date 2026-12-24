import test from 'node:test';
import assert from 'node:assert/strict';
import {reports,synchronize} from '../integrations/github-sync/sync.mjs';
const snapshot={schema_version:1,actualizado_at:'2026-12-24T00:00:00Z',moneda:'MXN',clientes:[{nombre:'Cliente',base:200,full:100}],miniaturas:[
 {id:'1',fecha:'2026-11-30',disenador:'ray',cliente:'Cliente',titulo:'Mini | A <b>',etapa:'MEDIAS',versiones:2,monto:150,pagado:false},
 {id:'2',fecha:'2026-12-01',disenador:'mattz',cliente:'Cliente',titulo:'Gratis',versiones:1,monto:0,pagado:true,confirmado_disenador_at:'2026-12-02'},
 {id:'3',fecha:'2026-12-01',disenador:'mattz',cliente:'Cliente',titulo:'Sin tarifa',versiones:1,monto:null,pagado:false},
 {id:'4',fecha:'2026-12-01',disenador:'mattz',cliente:'Cliente',titulo:'Recibido',versiones:1,monto:200,pagado:true,confirmado_disenador_at:'2026-12-02'}
]};
test('el resumen conserva meses, versiones, pagos de cero y montos sin asignar',()=>{
 const files=reports(snapshot);assert.deepEqual(JSON.parse(files['datos.json']),snapshot);
 assert.match(files['resumen.md'],/2026-12 \| mattz \| 3 \| 1 \| \$200.00 \| \$200.00 \| \$0.00/);
 assert.match(files['resumen.md'],/2026-11 \| ray \| 1 \| 0 \| \$150.00 \| \$0.00 \| \$150.00/);
 assert.match(files['miniaturas.md'],/A MEDIAS \| 2/);assert.match(files['miniaturas.md'],/Mini \\\| A &lt;b&gt;/);
 assert.throws(()=>reports({...snapshot,schema_version:2}),/inválido/);
});
test('el sincronizador no consulta ni escribe datos si el destino es público o no está autorizado',async()=>{
 const env={GITHUB_REPOSITORY:'nicoovargas/Thumbnail-Tracker-Datos',GITHUB_TOKEN:'test-github-token'};
 let calls=0,writes=0;
 await assert.rejects(synchronize({env,fetcher:async()=>{calls++;return Response.json({private:false,full_name:env.GITHUB_REPOSITORY});},write:async()=>writes++}),/privado/);
 assert.equal(calls,1);assert.equal(writes,0);
 await assert.rejects(synchronize({env:{...env,GITHUB_REPOSITORY:'other/repo'},fetcher:async()=>{calls++;},write:async()=>writes++}),/configurar/);assert.equal(calls,1);
});
test('el sincronizador guarda una copia completa después de validar privacidad y respuesta',async()=>{
 const env={GITHUB_REPOSITORY:'nicoovargas/Thumbnail-Tracker-Datos',GITHUB_TOKEN:'test-github-token'},writes=[];let calls=0;
 const fetcher=async(url,options)=>{calls++;if(calls===1){assert.match(url,/api.github.com/);assert.equal(options.headers.Authorization,'Bearer '+env.GITHUB_TOKEN);return Response.json({private:true,full_name:env.GITHUB_REPOSITORY});}assert.equal(options.headers.Authorization,'Bearer '+env.GITHUB_TOKEN);return Response.json(snapshot);};
 await synchronize({env,fetcher,write:async(path,body)=>writes.push({path,body})});assert.equal(writes.length,3);assert.deepEqual(JSON.parse(writes.find(x=>x.path.endsWith('datos.json')).body),snapshot);
 calls=0;writes.length=0;
 await assert.rejects(synchronize({env,fetcher:async()=>++calls===1?Response.json({private:true,full_name:env.GITHUB_REPOSITORY}):new Response('',{status:401}),write:async()=>writes.push(1)}),/401/);assert.equal(writes.length,0);
});
