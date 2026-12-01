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
const uuidPattern='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const projectIdPattern=new RegExp('^'+uuidPattern+'$');
const backupNamePattern=new RegExp('^VERTICE-proyecto-('+uuidPattern+')(?:[ ]*[(][0-9]+[)])?[.]json$');
const sectionPattern=/^S(?:0[1-9]|1[0-6])$/;
const projectRecords=new Set([
 'activities-v1','alternatives-v1','budget-v1','causal-validation-v1','data-cleanup-version',
 'h01-review-inbox-v1','indicators-v1','objectives-v1','problem-tree-v1','prototipo-v1',
 'results-v1','risks-v1','schedule-v1','sync-meta-v1','synthesis-v1','vester-prep-v1',
 'vester-prep-v2','vester-v1'
].map(key=>'formulador-cultural-'+key).concat('fc_active','vt-staging-evidence-v1'));
const isRecord=value=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
const managed=k=>typeof k==='string'&&(k.startsWith('formulador-cultural-')||k.startsWith('fc_')||k==='vt-staging-evidence-v1');
const rawGet=k=>get.call(storage,k),rawSet=(k,v)=>set.call(storage,k,v),rawRemove=k=>remove.call(storage,k);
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
 const name=String(d.S01?.nombre_del_proyecto||'Proyecto sin nombre').trim()||'Proyecto sin nombre';
 item.title=item.recoveryBackupOf?'Respaldo local · '+name:name;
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
const snapshot=()=>Object.fromEntries(keys().filter(k=>projectRecords.has(k)).map(k=>[k,rawGet(ns(current,k))]));
const hasLocalProject=id=>rawGet(ns(id,draftKey))!==null;
const sameSnapshot=(a,b)=>Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(key=>a[key]===b[key]);
const projectKeys=id=>Array.from({length:storage.length},(_,i)=>key.call(storage,i))
 .filter(k=>k?.startsWith(prefix+id+':')&&projectRecords.has(k.slice((prefix+id+':').length)))
 .map(k=>k.slice((prefix+id+':').length));
const projectSnapshot=id=>Object.fromEntries(projectKeys(id).map(k=>[k,rawGet(ns(id,k))]));
const revisionKey=id=>ns(id,'cloud-revision');
const archiveLocalProject=id=>{
 const records=projectSnapshot(id),draft=parse(records[draftKey],null);
 if(!isRecord(draft))throw Error('La copia local no admite un respaldo seguro. Conserva el borrador.');
 const backupId=uuid(),now=new Date().toISOString(),written=[];
 try{
   for(const [k,v] of Object.entries(records)){
     if(k===draftKey)continue;
     rawSet(ns(backupId,k),v);written.push(k);
   }
   rawSet(ns(backupId,draftKey),records[draftKey]);written.push(draftKey);
   if(!sameSnapshot(projectSnapshot(backupId),records))throw Error('La copia de seguridad no coincide.');
   const list=parse(rawGet(registryKey),[]);
   rawSet(registryKey,JSON.stringify([...list,{
     id:backupId,recoveryBackupOf:id,createdAt:now,updatedAt:now,
     title:'Respaldo local · '+String(draft.S01?.nombre_del_proyecto||'Proyecto'),
     sections:sectionCount(draft)
   }]));
   return backupId;
 }catch(error){
   for(const k of written)rawRemove(ns(backupId,k));
   throw Error('No se pudo conservar una copia local segura. La recuperación fue cancelada.');
 }
};
const restoreSnapshot=(id,records,{allowReplace=false}={})=>{
 if(!projectIdPattern.test(id)||!records||typeof records!=='object'||Array.isArray(records)
    ||!Object.entries(records).every(([k,v])=>projectRecords.has(k)&&validBackupRecord(k,v))){
   throw Error('Formato de respaldo incompatible.');
 }
 const restored=parse(records[draftKey],null);
 if(!isRecord(restored))throw Error('El respaldo no contiene un borrador válido.');
 if(records.fc_active&&!sectionPattern.test(records.fc_active))throw Error('Sección de recuperación inválida.');
 const original=projectSnapshot(id);
 if(hasLocalProject(id)){
   if(sameSnapshot(original,records))return {changed:false};
   if(!allowReplace)throw Error('Conflicto de versiones. El borrador local y la copia remota se conservaron.');
   const backupId=archiveLocalProject(id);
   try{
     for(const k of projectKeys(id))rawRemove(ns(id,k));
     for(const [k,v] of Object.entries(records))if(k!==draftKey)rawSet(ns(id,k),v);
     rawSet(ns(id,draftKey),records[draftKey]);
     if(!sameSnapshot(projectSnapshot(id),records))throw Error('La verificación local falló.');
   }catch(error){
     try{
       for(const k of projectKeys(id))rawRemove(ns(id,k));
       for(const [k,v] of Object.entries(original))if(k!==draftKey)rawSet(ns(id,k),v);
       if(original[draftKey]!==undefined)rawSet(ns(id,draftKey),original[draftKey]);
     }catch{}
     throw Error('La recuperación no se completó. Conserva el respaldo local y vuelve a intentarlo.');
   }
   const list=parse(rawGet(registryKey),[]);
   const item=list.find(p=>p.id===id);
   if(item){
     item.title=String(restored.S01?.nombre_del_proyecto||'Proyecto recuperado');
     item.sections=sectionCount(restored);item.updatedAt=new Date().toISOString();
     rawSet(registryKey,JSON.stringify(list));
   }
   return {changed:true,backupId};
 }
 for(const [k,v] of Object.entries(records))if(k!==draftKey)rawSet(ns(id,k),v);
 rawSet(ns(id,draftKey),records[draftKey]);
 const list=parse(rawGet(registryKey),[]);
 if(!list.some(p=>p.id===id))rawSet(registryKey,JSON.stringify([...list,{
   id,title:String(restored.S01?.nombre_del_proyecto||'Proyecto recuperado'),sections:sectionCount(restored)
 }]));
 return {changed:true,created:true};
};
const exportBackup=()=>{
 flush();
 const records=Object.fromEntries(keys().filter(k=>projectRecords.has(k)).map(k=>[k,rawGet(ns(current,k))]));
 const backup={format:'VERTICE_LOCAL_PROJECT',version:1,projectId:current,exportedAt:new Date().toISOString(),records};
 const blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='VERTICE-proyecto-'+current+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
};
const validBackupData=(value,depth=0)=>{
 if(depth>32)return false;
 if(Array.isArray(value))return value.every(item=>validBackupData(item,depth+1));
 if(!isRecord(value))return true;
 return Object.entries(value).every(([name,item])=>{
   if(['__proto__','prototype','constructor'].includes(name))return false;
   if(typeof item==='string'){
     // The existing section renderers use record IDs in DOM attributes.
     if(/id$/i.test(name)&&/['"<>&]/.test(item))return false;
     if(/url$/i.test(name)&&item&&!/^https?:[/][/]/i.test(item))return false;
   }
   return validBackupData(item,depth+1);
 });
};
const validBackupRecord=(name,value)=>{
 if(typeof value!=='string')return false;
 if(name==='fc_active')return sectionPattern.test(value);
 if(name==='formulador-cultural-data-cleanup-version')return true;
 const decoded=parse(value,null);
 const validShape=name==='vt-staging-evidence-v1'?Array.isArray(decoded)&&decoded.every(isRecord):isRecord(decoded);
 return validShape&&validBackupData(decoded);
};
const importBackup=async file=>{
 if(file.size>2097152)throw Error('El respaldo debe pesar como máximo 2 MB.');
 const backup=parse(await file.text(),null);
 if(backup?.format!=='VERTICE_LOCAL_PROJECT'||backup.version!==1||!isRecord(backup.records))
   throw Error('Selecciona un respaldo JSON de VÉRTICE.');
 if(ownerChanging||(rawGet(ownerKey)||'guest')!==owner)
   throw Error('La cuenta cambió. Vuelve a seleccionar el respaldo.');
 const id=backup.projectId??file.name.match(backupNamePattern)?.[1];
 if(typeof id!=='string'||!projectIdPattern.test(id))
   throw Error('Usa el nombre original del archivo de respaldo para recuperar el proyecto.');
 const records=Object.entries(backup.records).filter(([name])=>projectRecords.has(name));
 const draft=parse(backup.records[draftKey],null);
 if(!isRecord(draft)||!Object.entries(draft).every(([code,section])=>!sectionPattern.test(code)||isRecord(section))
    ||records.some(([name,value])=>!validBackupRecord(name,value)))
   throw Error('El respaldo contiene registros de proyecto inválidos.');
 const restore=()=>{
   if(ownerChanging||(rawGet(ownerKey)||'guest')!==owner)
     throw Error('La cuenta cambió. Vuelve a seleccionar el respaldo.');
   const list=parse(rawGet(registryKey),[]);
   const targetPrefix=prefix+id+':';
   const existing=Array.from({length:storage.length},(_,i)=>key.call(storage,i)).filter(k=>k?.startsWith(targetPrefix));
   if(existing.length||list.some(project=>project.id===id))
     throw Error('Ya existe un proyecto con ese identificador. Se conservó el proyecto de este navegador.');
   const now=new Date().toISOString();
   try{
     for(const [name,value] of records)if(name!==draftKey)rawSet(ns(id,name),value);
     rawSet(ns(id,draftKey),backup.records[draftKey]);
     rawSet(registryKey,JSON.stringify([...list,{
       id,title:String(draft.S01?.nombre_del_proyecto||'Proyecto recuperado'),
       sections:sectionCount(draft),createdAt:now,updatedAt:now
     }]));
   }catch(error){
     for(const [name] of records)remove.call(storage,ns(id,name));
     throw Error('No se pudo guardar el respaldo en este navegador. Conserva el archivo.');
   }
   return id;
 };
 return navigator.locks?navigator.locks.request(ns(id,draftKey),restore):restore();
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
 const backup=document.createElement('button');backup.type='button';backup.id='h01Backup';backup.textContent='Descargar respaldo';backup.onclick=safe(exportBackup);backup.style.minHeight='44px';
 const file=document.createElement('input');file.type='file';file.accept='.json,application/json';file.hidden=true;
 const restore=document.createElement('button');restore.type='button';restore.id='h01Restore';restore.textContent='Recuperar respaldo';restore.style.minHeight='44px';
 restore.onclick=()=>file.click();
 file.onchange=async()=>{
   const selected=file.files[0];
   if(!selected)return;
   restore.disabled=true;
   try{
     const id=await importBackup(selected);
     update();select.value=id;
     status.textContent='Respaldo recuperado en este navegador.';
     switchTo(id);
   }catch(error){status.textContent=error.message}
   finally{file.value='';restore.disabled=false;}
 };
 box.append(info,select,open,add,backup,restore,file,status);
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
         window.FC_ISOLATED_LEGACY_PROJECTS?fetchPages(()=>window.fcIsolatedProjectCloud('projects').select('id,title,updated_at').order('updated_at',{ascending:false}).order('id')):[],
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
   let syncTimer, syncing=false, blocked=false, pending=false, retryDelay=5000, recovering=false;
   const isBackup=()=>Boolean(parse(rawGet(registryKey),[]).find(p=>p.id===current)?.recoveryBackupOf);
   const scheduleSync=()=>{
     pending=true;
     clearTimeout(syncTimer);
     if(!blocked&&!recovering&&!isBackup()&&!ownerChanging&&owner!=='guest')syncTimer=setTimeout(()=>runSync(false),retryDelay);
   };
   onProjectWrite=()=>{
     syncStatus.textContent=blocked?'Conflicto de versiones. Cambios conservados localmente.':'Cambios locales pendientes de sincronizar';
     scheduleSync();
   };
   const runSync=async(manual)=>{
     if(syncing||recovering||ownerChanging||owner==='guest'||(!manual&&(blocked||!pending||isBackup())))return;
     if(!window.fcIsolatedProjectCloud?.()){if(pending&&!manual)scheduleSync();return;}
     syncing=true;pending=false;clearTimeout(syncTimer);
     try{await persistCloud(manual)}
     catch(error){pending=true;blocked=error.conflict===true;retryDelay=Math.min(retryDelay*2,60000);syncStatus.textContent=error.message||'Sincronización pendiente';}
     finally{syncing=false;if(pending&&!blocked)scheduleSync();}
   };
   window.addEventListener('online',()=>{if(!blocked)scheduleSync()});
   const saveCloud=button('Guardar en nube',()=>runSync(true));
   const persistCloud=async(manual)=>{
     const table=window.fcIsolatedProjectCloud?.();
     if(!table||ownerChanging)throw Error('Inicia sesión en la cuenta del borrador para sincronizar.');
     flush();
     const records=snapshot(), revision=uuid();
     let base=rawGet(revisionKey(current));
     if(manual){
       const remote=await table.select('revision,records').eq('id',current).maybeSingle();
       if(remote.error)throw Error('No se pudo consultar la nube. Conserva el respaldo local.');
       if(remote.data&&sameSnapshot(records,remote.data.records)){rawSet(revisionKey(current),remote.data.revision);blocked=false;retryDelay=5000;syncStatus.textContent='Guardado en nube';return;}
       if(remote.data&&remote.data.revision!==base){
         if(!confirm('Hay una versión diferente en nube. ¿Conservarla como respaldo local independiente y publicar el borrador de este dispositivo?')){pending=true;blocked=true;return;}
         const backupId=uuid();
         restoreSnapshot(backupId,remote.data.records);
         if(!sameSnapshot(projectSnapshot(backupId),remote.data.records))throw Error('No se pudo verificar el respaldo remoto.');
         const list=parse(rawGet(registryKey),[]);
         const item=list.find(p=>p.id===backupId);
         item.recoveryBackupOf=current;item.title='Respaldo de nube · '+item.title;
         rawSet(registryKey,JSON.stringify(list));
         base=remote.data.revision;
       }
     }
     const title=window.fcLocalProjects().find(p=>p.id===current)?.title||'Proyecto sin nombre';
     const data={title:title.slice(0,240),revision,records,updated_at:new Date().toISOString()};
     syncStatus.textContent='Sincronización pendiente';
     const response=base
       ?await table.update(data).eq('id',current).eq('revision',base).select('revision').maybeSingle()
       :await table.insert({...data,id:current}).select('revision').single();
     if(ownerChanging||!window.fcIsolatedProjectCloud?.())return;
     if(response.error?.code==='23505'||(!response.error&&!response.data)){
       throw Object.assign(Error('Conflicto de versiones. Se conservaron las copias local y remota.'),{conflict:true});
     }
     if(response.error)throw Error('Sincronización pendiente. El borrador local se conservó.');
     rawSet(revisionKey(current),response.data.revision);
     const checked=await table.select('revision,records').eq('id',current).maybeSingle();
     if(ownerChanging||!window.fcIsolatedProjectCloud?.())return;
     if(checked.error||!checked.data||checked.data.revision!==revision
        ||!isRecord(checked.data.records)||!sameSnapshot(records,checked.data.records)){
       throw Error('Guardado enviado, pero su integridad no pudo verificarse. Conserva el respaldo local.');
     }
     syncStatus.textContent=sameSnapshot(records,snapshot())?'Guardado en nube':'Cambios locales pendientes de sincronizar';
     blocked=false;retryDelay=5000;
     await window.fcH01RefreshCloud();
   };
   const openCloud=button('Continuar desde nube',async()=>{
     const table=window.fcIsolatedProjectCloud?.();
     if(!table||ownerChanging||!cloud.value)throw Error('Selecciona un proyecto de tu cuenta.');
     if(syncing)throw Error('Espera a que termine la sincronización.');
     recovering=true;clearTimeout(syncTimer);
     try{
     const id=cloud.value;
     flush();
     if(historicalIds.has(id)){
       const {data:project,error}=await window.fcIsolatedProjectCloud('projects').select('id,title,updated_at').eq('id',id).maybeSingle();
       if(error||!project)throw Error('No se pudo recuperar el proyecto histórico.');
       const [sections,evidence]=await Promise.all([
         fetchPages(()=>window.fcIsolatedProjectCloud('sections').select('code,data').eq('project_id',id).order('code')),
         fetchPages(()=>window.fcIsolatedProjectCloud('evidence').select('*').eq('project_id',id).order('id')),
       ]);
       if(ownerChanging||!window.fcIsolatedProjectCloud?.())return;
       const restored=Object.fromEntries(sections.map(row=>[row.code,row.data]));
       if(!restored.S01?.nombre_del_proyecto)restored.S01={...restored.S01,nombre_del_proyecto:project.title};
       const incoming={[draftKey]:JSON.stringify(restored),fc_active:'S01','vt-staging-evidence-v1':JSON.stringify(evidence)};
       const local=projectSnapshot(id);
       const changed=hasLocalProject(id)&&!sameSnapshot(local,incoming);
       if(changed&&!confirm('Hay dos versiones del proyecto. Local: '+sectionCount(parse(local[draftKey],{}))+
         ' secciones; nube: '+sectionCount(restored)+' secciones (actualizada '+new Date(project.updated_at).toLocaleString('es-CO')+
         '). ¿Recuperar la nube y conservar una copia local independiente de la versión anterior?'))return;
       restoreSnapshot(id,incoming,{allowReplace:changed});
     }else{
       const {data,error}=await table.select('id,revision,records,updated_at').eq('id',id).maybeSingle();
       if(ownerChanging||!window.fcIsolatedProjectCloud?.())return;
       if(error||!data)throw Error('No se pudo recuperar el proyecto. Se conservó el borrador local.');
       const local=projectSnapshot(id);
       const changed=hasLocalProject(id)&&!sameSnapshot(local,data.records);
       if(changed&&!confirm('Hay dos versiones del proyecto. Local: '+sectionCount(parse(local[draftKey],{}))+
         ' secciones; nube: '+sectionCount(parse(data.records?.[draftKey],{}))+
         ' secciones (actualizada '+new Date(data.updated_at).toLocaleString('es-CO')+
         '). ¿Recuperar la nube y conservar una copia local independiente de la versión anterior?'))return;
       restoreSnapshot(id,data.records,{allowReplace:changed});
       rawSet(revisionKey(id),data.revision);
     }
     if(id===current){
       clearTimeout(syncTimer);blocked=true;
       // The in-memory draft predates restoration; reload without re-saving it.
       dirty=false;
       location.reload();
       return;
     }
     switchTo(id);
     syncStatus.textContent='Guardado en nube';
     }finally{recovering=false;if(pending&&!blocked)scheduleSync();}
   });
   box.append(cloud,openCloud,saveCloud,syncStatus);
   window.fcH01RefreshCloud();
 }document.querySelector('#guidedJourney').before(box);update();
 window.addEventListener('storage',event=>{if(event.key===registryKey)update()});
 document.addEventListener('input',e=>{if(e.target.matches?.('[data-field]')){status.textContent='Cambios pendientes de guardar';clearTimeout(window.__h01SaveTimer);window.__h01SaveTimer=setTimeout(safe(()=>{flush();status.textContent='Guardado local';update()}),450)}});
 document.addEventListener('focusout',e=>{if(e.target.matches?.('[data-field]'))safe(()=>{flush();status.textContent='Guardado local';update()})()});
 const observer=new MutationObserver(()=>{update();territoryWarning()});observer.observe(document.querySelector('#fields'),{childList:true});document.addEventListener('input',e=>{if(e.target.matches?.('[data-field]'))territoryWarning()});territoryWarning();
 window.addEventListener('pagehide',()=>{try{if(typeof dirty!=='undefined'&&dirty)flush()}catch{}});
}
document.addEventListener('DOMContentLoaded',mount,{once:true});
})();
