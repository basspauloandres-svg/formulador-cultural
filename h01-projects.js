/* H01: staging-only, local project storage. The document reload is the isolation boundary. */
(()=>{
'use strict';
if(!window.FC_LOCAL_PROJECTS)return;
const storage=localStorage, proto=Storage.prototype;
const get=proto.getItem,set=proto.setItem,remove=proto.removeItem,key=proto.key;
// Device-local segregation, not a substitute for server-side authorization.
const ownerKey='vt:h01:owner:v1';
const owner=get.call(storage,ownerKey)||'guest';
const suffix=owner==='guest'?'':':account:'+encodeURIComponent(owner);
const registryKey='vt:h01:registry:v1'+suffix,activeKey='vt:h01:active:v1'+suffix,prefix=owner==='guest'?'vt:h01:project:':'vt:h01:account:'+encodeURIComponent(owner)+':project:';

const draftKey='formulador-cultural-prototipo-v1';
const managed=k=>typeof k==='string'&&(k.startsWith('formulador-cultural-')||k.startsWith('fc_')||k==='vt-staging-evidence-v1');
const rawGet=k=>get.call(storage,k),rawSet=(k,v)=>set.call(storage,k,v);
const parse=(v,f)=>{try{return JSON.parse(v)||f}catch{return f}};
let registry=parse(rawGet(registryKey),[]);
if(!Array.isArray(registry))registry=[];
// Recover only valid draft records in the current immutable owner namespace.
// Never scan other account namespaces or copy guest records into an account.
const recovered=[];
const draftSuffix=':'+draftKey;
for(let i=0;i<storage.length;i++){
 const k=key.call(storage,i);
 if(!k?.startsWith(prefix)||!k.endsWith(draftSuffix))continue;
 const projectId=k.slice(prefix.length,-draftSuffix.length);
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(projectId)||registry.some(p=>p?.id===projectId))continue;
 const record=parse(rawGet(k),null);
 if(!record||typeof record!=='object'||Array.isArray(record)||!Object.keys(record).some(code=>/^S(?:0[1-9]|1[0-6])$/.test(code)))continue;
 recovered.push({id:projectId,title:String(record.S01?.nombre_del_proyecto||'Proyecto local recuperado'),updatedAt:null,createdAt:null,recovered:true});
}
if(recovered.length){registry=[...registry,...recovered];rawSet(registryKey,JSON.stringify(registry));}
// The URL anchors each document to its project even when another tab changes selection.
const requested=new URL(location.href).searchParams.get('project');
// If the active pointer is absent or stale, resume an existing project
// in the same owner namespace rather than creating a new blank project.
const remembered=rawGet(activeKey);
let id=registry.some(p=>p.id===requested)?requested:
 registry.some(p=>p.id===remembered)?remembered:
 [...registry].filter(p=>p&&typeof p.id==='string'&&p.id)
 .sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')))[0]?.id;
const uuid=()=>crypto.randomUUID();
const ns=(p,k)=>prefix+p+':'+k;
if(!registry.some(p=>p.id===id)){
 const oldKeys=[];for(let i=0;i<storage.length;i++){const k=key.call(storage,i);if(owner==='guest'&&managed(k))oldKeys.push(k)}
 id=uuid();
 // Copy, never delete historical keys. Publish registry only after successful copy.
 for(const k of oldKeys)rawSet(ns(id,k),rawGet(k));
 const old=parse(rawGet(ns(id,draftKey)),{});
 registry=[...registry,{id,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),title:old.S01?.nombre_del_proyecto||'Proyecto inicial'}];
 rawSet(registryKey,JSON.stringify(registry));rawSet(activeKey,id);
}
const current=id;
rawSet(activeKey,current);
const sectionStateContent={
 vester_preparation:['items'],vester_preparation_v2:['items'],
 vester_state:['selected','relations'],causal_validation:['pairs'],
 tree_state:['nodes'],objectives_state:['items'],
 completion_state:['items'],results_state:['items'],schedule_state:['items'],
 budget_state:['items','activityStatus'],risk_state:['items','assessments']
};
const hasContent=value=>{
 if(value==null)return false;
 if(typeof value==='string')return Boolean(value.trim());
 if(typeof value==='object')return Object.values(value).some(hasContent);
 return true;
};
const sectionCount=draft=>Object.entries(draft).filter(([code,fields])=>
 /^S(?:0[1-9]|1[0-6])$/.test(code)&&Object.entries(fields||{}).some(([field,value])=>{
  const contentKeys=sectionStateContent[field];
  return contentKeys?contentKeys.some(key=>hasContent(value?.[key])):hasContent(value);
 })
).length;
const currentUrl=new URL(location.href);
if(currentUrl.searchParams.get('project')!==current){currentUrl.searchParams.set('project',current);history.replaceState(history.state,'',currentUrl)}
const navigateTo=target=>{const url=new URL(location.href);url.searchParams.set('project',target);location.assign(url)};
const keys=()=>{const result=[];for(let i=0;i<storage.length;i++){const k=key.call(storage,i);if(k?.startsWith(prefix+current+':'))result.push(k.slice((prefix+current+':').length))}return result};
const refreshMeta=()=>{
 const list=parse(rawGet(registryKey),[]),d=parse(rawGet(ns(current,draftKey)),{});
 const item=list.find(x=>x.id===current);if(!item)return;
 item.title=String(d.S01?.nombre_del_proyecto||'Proyecto sin nombre').trim()||'Proyecto sin nombre';
 item.updatedAt=new Date().toISOString();item.sections=sectionCount(d);
 rawSet(registryKey,JSON.stringify(list));
};
proto.getItem=function(k){return get.call(this,this===storage&&managed(String(k))?ns(current,k):k)};
let onProjectWrite;
proto.setItem=function(k,v){
 const scoped=this===storage&&managed(String(k)),target=scoped?ns(current,k):k;
 const changed=scoped&&onProjectWrite&&rawGet(target)!==String(v);
 set.call(this,target,v);
 if(scoped&&k===draftKey)refreshMeta();
 if(changed)onProjectWrite();
};
proto.removeItem=function(k){return remove.call(this,this===storage&&managed(String(k))?ns(current,k):k)};
// Keep the originating document alive while a review is in flight.
// Other projects may be opened in another tab; do not abandon a live request.
const pendingReviews=new Map();
window.fcH01BeginReview=(section,field)=>{const token=uuid();pendingReviews.set(token,{section,field});return token};
window.fcH01EndReview=token=>pendingReviews.delete(token);
window.fcH01PendingReviewCount=()=>pendingReviews.size;
const reviewKey='formulador-cultural-h01-review-inbox-v1';
window.fcH01StoreReview=(entry)=>{
 if(entry.projectId!==current||!entry.section||!entry.field||!entry.requestId)return false;
 const inbox=parse(localStorage.getItem(reviewKey),{});
 inbox[entry.section+':'+entry.field]=entry;
 localStorage.setItem(reviewKey,JSON.stringify(inbox));return true;
};
window.fcH01GetReview=(section,field)=>parse(localStorage.getItem(reviewKey),{})[section+':'+field]||null;
window.fcH01ClearReview=(section,field)=>{const inbox=parse(localStorage.getItem(reviewKey),{});delete inbox[section+':'+field];localStorage.setItem(reviewKey,JSON.stringify(inbox))};
const openProject=target=>{
 if(!pendingReviews.size){navigateTo(target);return}
 const url=new URL(location.href);url.searchParams.set('project',target);
 const other=window.open(url.href,'_blank');
 if(!other){alert('Permite abrir otra pestaña para continuar mientras termina la consulta del proyecto actual.');return}
 other.opener=null;
};
const flush=()=>{if(typeof saveLocal==='function')saveLocal();refreshMeta()};
const projectIdPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const backupKey=k=>managed(k)&&!/(token|secret|password|credential|auth)/i.test(k);
const snapshot=()=>Object.fromEntries(keys().filter(backupKey).map(k=>[k,rawGet(ns(current,k))]));
const hasLocalProject=id=>rawGet(ns(id,draftKey))!==null;
const sameSnapshot=(a,b)=>Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(key=>a[key]===b[key]);
const revisionKey=id=>ns(id,'cloud-revision');
const restoreSnapshot=(id,records)=>{
 if(!projectIdPattern.test(id)||!records||typeof records!=='object'||Array.isArray(records)
    ||!Object.entries(records).every(([k,v])=>backupKey(k)&&typeof v==='string')){
   throw Error('Formato de respaldo incompatible.');
 }
 const restored=parse(records[draftKey],null);
 if(!restored||typeof restored!=='object'||Array.isArray(restored))throw Error('El respaldo no contiene un borrador válido.');
 if(records.fc_active&&!/^S(?:0[1-9]|1[0-6])$/.test(records.fc_active))throw Error('Sección de recuperación inválida.');
 if(hasLocalProject(id)){
   const existing=Object.fromEntries(Object.keys(records).map(k=>[k,rawGet(ns(id,k))]));
   const count=Array.from({length:storage.length},(_,i)=>key.call(storage,i))
     .filter(k=>k?.startsWith(prefix+id+':')&&backupKey(k.slice((prefix+id+':').length))).length;
   if(count!==Object.keys(records).length||!sameSnapshot(existing,records))throw Error('Conflicto de versiones. El borrador local y la copia remota se conservaron.');
   return;
 }
 // Publish the draft last. A failed copy cannot be mistaken for a restorable draft.
 for(const [k,v] of Object.entries(records))if(k!==draftKey)rawSet(ns(id,k),v);
 rawSet(ns(id,draftKey),records[draftKey]);
 const list=parse(rawGet(registryKey),[]);
 if(!list.some(p=>p.id===id))rawSet(registryKey,JSON.stringify([...list,{
   id,title:String(restored.S01?.nombre_del_proyecto||'Proyecto recuperado'),sections:sectionCount(restored)
 }]));
};
const exportBackup=()=>{
 flush();
 const backup={format:'VERTICE_LOCAL_PROJECT',version:1,projectId:current,exportedAt:new Date().toISOString(),records:snapshot()};
 const blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='VERTICE-proyecto-'+current+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
};
const importBackup=async file=>{
 if(!file||file.size>2097152)throw Error('Selecciona un respaldo válido de hasta 2 MB.');
 const data=JSON.parse(await file.text());
 if(data?.format!=='VERTICE_LOCAL_PROJECT'||data.version!==1)throw Error('Formato de respaldo incompatible.');
 const legacyId=file.name.match(/^VERTICE-proyecto-([0-9a-f-]{36})\.json$/i)?.[1];
 const id=data.projectId||legacyId;
 if(ownerChanging)throw Error('La cuenta cambió durante la recuperación.');
 restoreSnapshot(id,data.records);
 return id;
};
const switchTo=target=>{
 if(!parse(rawGet(registryKey),[]).some(p=>p.id===target))throw Error('Proyecto no disponible');
 if(target===current)return;
 flush();rawSet(activeKey,target);openProject(target);
};
const create=()=>{
 flush();const next=uuid(),now=new Date().toISOString();
 rawSet(ns(next,draftKey),'{}');rawSet(ns(next,'fc_active'),'S01');
 const list=parse(rawGet(registryKey),[]);list.push({id:next,title:'Proyecto sin nombre',createdAt:now,updatedAt:now,sections:0});
 rawSet(registryKey,JSON.stringify(list));rawSet(activeKey,next);openProject(next);
};
window.fcLocalProjectId=()=>current;
window.fcH01LocalOwner=()=>owner;
let ownerChanging=false;
window.fcH01SetAuthenticatedOwner=userId=>{
 const next=typeof userId==='string'&&userId.trim()?userId:'guest';
 if(next===owner||ownerChanging)return;
 // Save to the old immutable namespace before selecting the new one.
 ownerChanging=true;
 try{
   flush();rawSet(ownerKey,next);
   const url=new URL(location.href);url.searchParams.delete('project');
   location.replace(url.href);
 }catch(e){ownerChanging=false;throw e}
};
window.addEventListener('storage',event=>{
 if(event.key===ownerKey&&(event.newValue||'guest')!==owner&&!ownerChanging){
   // Do not allow an old tab to continue exposing an account's workspace.
   ownerChanging=true;
   try{flush()}finally{document.body?.replaceChildren();location.reload()}
 }
});

window.fcLocalProjects=()=>parse(rawGet(registryKey),[]).map(p=>p.id===current
 ?{...p,sections:sectionCount(parse(rawGet(ns(current,draftKey)),{}))}
 :{...p});
window.fcCreateLocalProject=create;
window.fcSwitchLocalProject=switchTo;
window.fcLocalProjectStorageKeys=keys;
function territoryWarning(){
 const fields=document.querySelector('#fields');
 if(!fields||typeof active==='undefined'||active!=='S01')return;
 const city=fields.querySelector('[data-field="municipio"]'),title=fields.querySelector('[data-field="nombre_del_proyecto"]'),idea=fields.querySelector('[data-field="idea_inicial_usuario"]'),dept=fields.querySelector('[data-field="departamento"]');
 if(!city||!title||!idea)return;
 let box=fields.querySelector('#h01TerritoryWarning');
 const normalize=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 // Explicit place mentions only: conservative Caldas pilot, not a national gazetteer.
 const names=['Aguadas','Anserma','Aranzazu','Belalcázar','Chinchiná','Filadelfia','La Dorada','La Merced','Manizales','Manzanares','Marmato','Marquetalia','Marulanda','Neira','Norcasia','Pácora','Palestina','Pensilvania','Riosucio','Risaralda','Salamina','Samaná','San José','Supía','Victoria','Villamaría','Viterbo'];
 const declared=normalize(city.value),department=normalize(dept?.value);
 const mentioned=names.filter(n=>new RegExp('(?:^|[^a-z])'+normalize(n)+'(?:$|[^a-z])').test(normalize(title.value+' '+idea.value+' '+(draft.S02?.territorio_o_lugar_de_intervencion||''))));
 const conflicts=mentioned.filter(n=>normalize(n)!==declared);
 const applicable=names.some(n=>normalize(n)===declared)&&(!department||department==='caldas')&&conflicts.length>0;
 if(!applicable){if(box)box.hidden=true;return}
 const signature=JSON.stringify([city.value,dept?.value,title.value,idea.value,draft.S02?.territorio_o_lugar_de_intervencion||'']);
 if(!box){box=document.createElement('div');box.id='h01TerritoryWarning';box.className='vt-territory-check';box.setAttribute('role','status');city.closest('.field')?.append(box)}
 if(box.dataset.signature===signature){box.hidden=false;return}
 box.dataset.signature=signature;box.hidden=false;box.replaceChildren();
 const message=document.createElement('p');message.textContent='Posible discrepancia territorial: municipio declarado '+city.value+'; otros lugares mencionados: '+conflicts.join(', ')+'. Revisa la idea, el nombre y el contexto. Puede tratarse de un proyecto intermunicipal. Los datos se conservan.';
 const accept=document.createElement('button');accept.type='button';accept.textContent='Conservar con justificación';
 const note=document.createElement('p');note.hidden=true;
 const previous=draft.S01?.h01_territory_decision;
 const showDecision=reason=>{note.textContent='Decisión registrada: '+reason;note.hidden=false};
 if(previous?.signature===signature)showDecision(previous.reason);
 accept.onclick=()=>{const reason=prompt('Justifica por qué deben conservarse los lugares indicados:')?.trim();if(!reason)return;draft.S01.h01_territory_decision={signature,reason,at:new Date().toISOString()};saveLocal();showDecision(reason)};
 box.append(message,accept,note);
}
function mount(){
 const host=document.querySelector('#authCard');if(!host)return;
 const box=document.createElement('section');box.className='guided-journey';box.id='h01Projects';box.style.cssText='position:relative;display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:12px;margin:12px 0;background:#112c37;color:#f0f7f5';
 const info=document.createElement('div');info.style.flex='1 1 180px';
 const heading=document.createElement('strong');heading.textContent='Mis proyectos';
 const detail=document.createElement('div');detail.className='auth-help';detail.id='h01ActiveProject';info.append(heading,detail);
 const select=document.createElement('select');select.id='h01ProjectSelect';select.setAttribute('aria-label','Mis proyectos');select.style.cssText='max-width:100%;min-width:0;flex:1 1 160px;min-height:44px';
 const open=document.createElement('button');open.type='button';open.id='h01Continue';open.textContent='Continuar proyecto';open.style.minHeight='44px';
 const add=document.createElement('button');add.type='button';add.id='h01New';add.textContent='Nuevo proyecto';add.className='primary';add.style.minHeight='44px';
 const status=document.createElement('span');status.className='auth-help';status.setAttribute('role','status');status.textContent=owner==='guest'?'Proyectos locales sin sesión. Si guardaste con una cuenta, inicia sesión con esa misma cuenta.':'Proyectos locales de tu cuenta, en este navegador.';
 const update=()=>{const list=window.fcLocalProjects(),item=list.find(p=>p.id===current),selected=select.value||current;const signature=JSON.stringify(list.map(p=>[p.id,p.title]));if(select.dataset.signature!==signature){select.replaceChildren(...list.map(p=>{const o=document.createElement('option');o.value=p.id;o.textContent=p.title;return o}));select.value=list.some(p=>p.id===selected)?selected:current;select.dataset.signature=signature}detail.textContent=(item?.title||'Proyecto sin nombre')+' · '+(item?.sections||0)+'/16 secciones con registro · '+(item?.updatedAt?new Date(item.updatedAt).toLocaleString('es-CO'):'');};
 const safe=fn=>()=>{try{fn()}catch(e){status.textContent='No se pudo guardar o cambiar de proyecto. Conserva esta página y revisa el almacenamiento.';console.error(e)}};
 // Preserve the clicked control during the input blur/autosave cycle. The
 // switch itself still flushes the active project before navigating.
 open.addEventListener('pointerdown',event=>{if(event.button===0)event.preventDefault()});
 add.addEventListener('pointerdown',event=>{if(event.button===0)event.preventDefault()});
 open.onclick=safe(()=>switchTo(select.value));add.onclick=safe(create);
 const backup=document.createElement('button');backup.type='button';backup.id='h01Backup';backup.textContent='Descargar respaldo';backup.onclick=safe(exportBackup);
 box.append(info,select,open,add,backup,status);
 if(window.FC_ISOLATED_PROJECT_CLOUD){
   const cloud=document.createElement('select');cloud.setAttribute('aria-label','Proyectos en nube');
   const syncStatus=document.createElement('p');syncStatus.setAttribute('role','status');syncStatus.textContent='Guardado local';
   onProjectWrite=()=>{
     if(syncStatus.textContent==='Guardado en nube')syncStatus.textContent='Cambios locales pendientes de sincronizar';
   };
   const button=(label,action)=>{
     const b=document.createElement('button');b.type='button';b.textContent=label;
     b.onclick=async()=>{
       b.disabled=true;
       try{await action()}catch(error){syncStatus.textContent=error.message||'Sincronización pendiente';}
       finally{b.disabled=false;}
     };
     return b;
   };
   let historicalIds=new Set();
   async function fetchPages(query){
     const list=[];
     for(let offset=0;;offset+=200){
       if(ownerChanging||!window.fcIsolatedProjectCloud?.())throw Error('La sesión cambió.');
       const {data,error}=await query().range(offset,offset+199);
       if(error)throw Error('Sincronización pendiente. Conserva el respaldo local.');
       list.push(...data);
       if(data.length<200)return list;
     }
   }
   window.fcH01RefreshCloud=async()=>{
     if(ownerChanging||!window.fcIsolatedProjectCloud?.())return;
     try{
       const [saved,history]=await Promise.all([
         fetchPages(()=>window.fcIsolatedProjectCloud().select('id,title,updated_at').order('updated_at',{ascending:false}).order('id')),
         fetchPages(()=>window.fcIsolatedProjectCloud('projects').select('id,title,updated_at').order('updated_at',{ascending:false}).order('id')),
       ]);
       if(ownerChanging||!window.fcIsolatedProjectCloud?.())return;
       const savedIds=new Set(saved.map(p=>p.id)),legacy=history.filter(p=>!savedIds.has(p.id));
       historicalIds=new Set(legacy.map(p=>p.id));
       const list=[...saved,...legacy], selected=cloud.value;
       cloud.replaceChildren(new Option('Selecciona un proyecto de tu cuenta',''),...list.map(p=>
         new Option(p.title+' · '+new Date(p.updated_at).toLocaleString('es-CO'),p.id)));
       if(list.some(p=>p.id===selected))cloud.value=selected;
     }catch(error){
       if(!ownerChanging)syncStatus.textContent=error.message;
     }
   };
   const saveCloud=button('Guardar en nube',async()=>{
     const table=window.fcIsolatedProjectCloud?.();
     if(!table||ownerChanging)throw Error('Inicia sesión en la cuenta del borrador para sincronizar.');
     flush();
     const records=snapshot(), base=rawGet(revisionKey(current)),revision=uuid();
     const title=window.fcLocalProjects().find(p=>p.id===current)?.title||'Proyecto sin nombre';
     const data={title:title.slice(0,240),revision,records,updated_at:new Date().toISOString()};
     syncStatus.textContent='Sincronización pendiente';
     const response=base
       ?await table.update(data).eq('id',current).eq('revision',base).select('revision').maybeSingle()
       :await table.insert({...data,id:current}).select('revision').single();
     if(ownerChanging||!window.fcIsolatedProjectCloud?.())return;
     if(response.error?.code==='23505'||(!response.error&&!response.data)){
       throw Error('Conflicto de versiones. Se conservaron las copias local y remota.');
     }
     if(response.error)throw Error('Sincronización pendiente. El borrador local se conservó.');
     rawSet(revisionKey(current),response.data.revision);
     syncStatus.textContent=sameSnapshot(records,snapshot())?'Guardado en nube':'Cambios locales pendientes de sincronizar';
     await window.fcH01RefreshCloud();
   });
   const openCloud=button('Continuar desde nube',async()=>{
     const table=window.fcIsolatedProjectCloud?.();
     if(!table||ownerChanging||!cloud.value)throw Error('Selecciona un proyecto de tu cuenta.');
     const id=cloud.value;
     flush();
     if(historicalIds.has(id)){
       const {data:project,error}=await window.fcIsolatedProjectCloud('projects').select('id,title').eq('id',id).maybeSingle();
       if(error||!project)throw Error('No se pudo recuperar el proyecto histórico.');
       const [sections,evidence]=await Promise.all([
         fetchPages(()=>window.fcIsolatedProjectCloud('sections').select('code,data').eq('project_id',id).order('code')),
         fetchPages(()=>window.fcIsolatedProjectCloud('evidence').select('*').eq('project_id',id).order('id')),
       ]);
       if(ownerChanging||!window.fcIsolatedProjectCloud?.())return;
       const restored=Object.fromEntries(sections.map(row=>[row.code,row.data]));
       if(!restored.S01?.nombre_del_proyecto)restored.S01={...restored.S01,nombre_del_proyecto:project.title};
       restoreSnapshot(id,{[draftKey]:JSON.stringify(restored),fc_active:'S01','vt-staging-evidence-v1':JSON.stringify(evidence)});
     }else{
       const {data,error}=await table.select('id,revision,records').eq('id',id).maybeSingle();
       if(ownerChanging||!window.fcIsolatedProjectCloud?.())return;
       if(error||!data)throw Error('No se pudo recuperar el proyecto. Se conservó el borrador local.');
       restoreSnapshot(id,data.records);
       rawSet(revisionKey(id),data.revision);
     }
     switchTo(id);
     syncStatus.textContent='Guardado en nube';
   });
   const file=document.createElement('input');file.type='file';file.accept='.json,application/json';file.hidden=true;
   const restore=button('Recuperar respaldo',async()=>file.click());
   file.onchange=async()=>{
     try{
       if(ownerChanging)return;
       flush();
       const id=await importBackup(file.files[0]);
       if(!ownerChanging)switchTo(id);
     }catch(error){syncStatus.textContent=error.message||'No se pudo recuperar el respaldo.';}
     finally{file.value='';}
   };
   box.append(cloud,openCloud,saveCloud,restore,file,syncStatus);
   window.fcH01RefreshCloud();
 }
 document.querySelector('#guidedJourney').before(box);update();
 window.addEventListener('storage',event=>{if(event.key===registryKey)update()});
 document.addEventListener('input',e=>{if(e.target.matches?.('[data-field]')){status.textContent='Cambios pendientes de guardar';clearTimeout(window.__h01SaveTimer);window.__h01SaveTimer=setTimeout(safe(()=>{flush();status.textContent='Guardado local';update()}),450)}});
 document.addEventListener('focusout',e=>{if(e.target.matches?.('[data-field]'))safe(()=>{flush();status.textContent='Guardado local';update()})()});
 const observer=new MutationObserver(()=>{update();territoryWarning()});observer.observe(document.querySelector('#fields'),{childList:true});document.addEventListener('input',e=>{if(e.target.matches?.('[data-field]'))territoryWarning()});territoryWarning();
 window.addEventListener('pagehide',()=>{try{if(typeof dirty!=='undefined'&&dirty)flush()}catch{}});
}
document.addEventListener('DOMContentLoaded',mount,{once:true});
})();
