// DOM-level integration with simulated Supabase responses. Does not contact hosted services.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM, VirtualConsole } from 'jsdom';

const source = await readFile(new URL('../h01-projects.js',import.meta.url),'utf8');
const owner = 'owner-A';
const draftKey='formulador-cultural-prototipo-v1';
const id='00000000-0000-4000-8000-000000000041';
const historical='00000000-0000-4000-8000-000000000042';
const legacyCloud='00000000-0000-4000-8000-000000000043';
const snapshot=id=>({[draftKey]:JSON.stringify({S01:{nombre_del_proyecto:id},S11:{completion_state:{items:[{id:'A-1',confirmed:true}]}}}),fc_active:'S13'});
const projects=new Map([[id,{id,title:'Tumaco sintético',revision:'r1',updated_at:'2026-11-30',records:snapshot('Tumaco sintético')}]]);
let offline=false;
function table(name) {
  if(name){
    const legacy = {id:legacyCloud,title:'Proyecto histórico de nube',updated_at:'2026-11-29'};
    const records={projects:[legacy],sections:[{code:'S01',data:{municipio:'Tumaco'}}],
      evidence:[{id:'E-LEGACY',text:'Evidencia histórica sintética'}]};
    return {select(){return this},order(){return this},eq(){return this},
      range(){return Promise.resolve({data:records[name]})},
      maybeSingle(){return Promise.resolve({data:legacy})}};
  }
  let mode='select', payload, filters={};
  const execute=()=>{
    if(offline)return {error:{message:'offline'}};
    const match=[...projects.values()].filter(p=>Object.entries(filters).every(([k,v])=>p[k]===v));
    if(mode==='insert'){
      if(projects.has(payload.id))return {error:{code:'23505'}};
      projects.set(payload.id,payload);
      return {data:payload};
    }
    if(mode==='update'){
      if(!match.length)return {data:null};
      Object.assign(match[0],payload);
      return {data:match[0]};
    }
    return {data:match[0]||null};
  };
  return {
    select(){return this}, eq(k,v){filters[k]=v;return this},
    order(){return this}, range(){return Promise.resolve({data:offline?null:[...projects.values()],error:offline?{}:null})},
    insert(value){mode='insert';payload=value;return this}, update(value){mode='update';payload=value;return this},
    single(){return Promise.resolve(execute())}, maybeSingle(){return Promise.resolve(execute())},
  };
}
function browser() {
  const dom=new JSDOM('<div id="authCard"></div><div id="guidedJourney"></div><div id="fields"></div>',
    {url:'http://127.0.0.1:8765/', runScripts:'outside-only',virtualConsole:new VirtualConsole()});
  const w=dom.window;
  w.FC_LOCAL_PROJECTS=true;
  w.FC_ISOLATED_PROJECT_CLOUD=true;
  w.localStorage.setItem('vt:h01:owner:v1',owner);
  w.fcIsolatedProjectCloud=table;
  w.eval(source);
  return dom;
}
const settle=()=>new Promise(resolve=>setTimeout(resolve,12));
const control=(w,label)=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===label);
const state=w=>[...w.document.querySelectorAll('[role=status]')].map(e=>e.textContent).join(' ');
const a=browser(),b=browser();
try{
 await settle();
 const w=a.window, second=b.window;
 const cloud=w.document.querySelector('[aria-label="Proyectos en nube"]');
 assert.equal(cloud.options[1].value,id);
 cloud.value=id;
 control(w,'Continuar desde nube').click();
 await settle();
 const localKey='vt:h01:account:owner-A:project:'+id+':';
 assert.equal(w.localStorage.getItem(localKey+draftKey),projects.get(id).records[draftKey]);
 assert.equal(w.localStorage.getItem(localKey+'fc_active'),'S13');
 assert.equal(second.localStorage.getItem(localKey+draftKey),null);
 second.document.querySelector('[aria-label="Proyectos en nube"]').value=id;
 control(second,'Continuar desde nube').click();
 await settle();
 assert.equal(second.localStorage.getItem(localKey+draftKey),projects.get(id).records[draftKey]);
 assert.equal(second.localStorage.getItem(localKey+'fc_active'),'S13');
 cloud.value=legacyCloud;
 control(w,'Continuar desde nube').click();
 await settle();
 const legacyKey='vt:h01:account:owner-A:project:'+legacyCloud+':';
 assert.equal(JSON.parse(w.localStorage.getItem(legacyKey+draftKey)).S01.municipio,'Tumaco');
 assert.equal(JSON.parse(w.localStorage.getItem(legacyKey+'vt-staging-evidence-v1'))[0].id,'E-LEGACY');
 const backup=w.document.querySelector('input[type=file]');
 Object.defineProperty(backup,'files',{value:[{name:'VERTICE-proyecto-'+historical+'.json',size:200,
   text:async()=>JSON.stringify({format:'VERTICE_LOCAL_PROJECT',version:1,records:snapshot('Histórico')})}]});
 backup.dispatchEvent(new w.Event('change'));
 await settle();
 assert.equal(w.localStorage.getItem('vt:h01:account:owner-A:project:'+historical+':fc_active'),'S13');
 control(w,'Guardar en nube').click();
 await settle();
 const active=w.fcLocalProjectId();
 const first=projects.get(active);
 assert.ok(first&&first.id===active);
 w.localStorage.setItem(draftKey,JSON.stringify({S01:{nombre_del_proyecto:'Cambio offline'}}));
 offline=true;
 control(w,'Guardar en nube').click();
 await settle();
 assert.match(state(w),/Sincronización pendiente/);
 assert.match(w.localStorage.getItem(draftKey),/Cambio offline/);
 offline=false;
 first.revision='edición concurrente';
 control(w,'Guardar en nube').click();
 await settle();
 assert.match(state(w),/Conflicto de versiones/);
 assert.equal(first.revision,'edición concurrente');
 assert.match(w.localStorage.getItem(draftKey),/Cambio offline/);
 console.log('PASS DOM simulado: listado por sesión, restauración, respaldo histórico, guardado, desconexión y conflicto.');
}finally{a.window.close();b.window.close();}
