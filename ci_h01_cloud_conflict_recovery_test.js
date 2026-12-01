const fs=require('fs'),vm=require('vm'),assert=require('assert');
const source=fs.readFileSync('h01-projects.js','utf8');
const start=source.indexOf('const sameSnapshot='),end=source.indexOf('const exportBackup=',start);
assert(start>=0&&end>start,'Cannot locate recovery implementation');
const recovery=source.slice(start,end);
const eq=(a,b)=>Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>a[k]===b[k]);
function fixture(owner='ownerA'){
 let num=0;
 const data=new Map(),prefix='vt:h01:account:'+owner+':project:',draftKey='formulador-cultural-prototipo-v1',registryKey='registry:'+owner;
 const storage={get length(){return data.size},key(i){return [...data.keys()][i]??null},
  getItem(k){return data.has(k)?data.get(k):null},setItem(k,v){data.set(k,String(v))},removeItem(k){data.delete(k)}};
 const ns=(id,k)=>prefix+id+':'+k,rawGet=k=>storage.getItem(k),rawSet=(k,v)=>storage.setItem(k,v),rawRemove=k=>storage.removeItem(k);
 const parse=(v,f)=>{try{return JSON.parse(v)||f}catch{return f}};
 const context={storage,key:storage.key,projectRecords:new Set([draftKey,'fc_active']),prefix,draftKey,registryKey,ns,rawGet,rawSet,rawRemove,parse,
  uuid:()=>('00000000-0000-4000-8000-'+String(++num).padStart(12,'0')),
  projectIdPattern:/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
  sectionPattern:/^S(?:0[1-9]|1[0-6])$/,
  isRecord:v=>Boolean(v)&&typeof v==='object'&&!Array.isArray(v),
  hasLocalProject:id=>rawGet(ns(id,draftKey))!==null,
  sectionCount:d=>Object.keys(d).filter(k=>/^S\d{2}$/.test(k)).length,
  validBackupRecord:(k,v)=>typeof v==='string'&&(k==='fc_active'?/^S\d{2}$/.test(v):Boolean(parse(v,null)))};
 vm.createContext(context);
 vm.runInContext(recovery+';globalThis.api={restoreSnapshot,projectSnapshot};',context);
 return {...context,api:context.api};
}
const id='2877dc98-d125-4f53-abc3-535d9db9b233';
const f=fixture();
f.rawSet(f.registryKey,JSON.stringify([{id,title:'Original'}]));
f.rawSet(f.ns(id,f.draftKey),JSON.stringify({S01:{title:'Local'},S06:{relations:{a:3,b:0}}}));
f.rawSet(f.ns(id,'fc_active'),'S06');
const local=f.api.projectSnapshot(id);
const remote={[f.draftKey]:JSON.stringify({S01:{title:'Nube'},S06:{relations:{a:3,b:0,c:2}},S09:{objective:'Nuevo'}}),fc_active:'S09'};
assert.throws(()=>f.api.restoreSnapshot(id,remote),/Conflicto de versiones/);
assert(eq(f.api.projectSnapshot(id),local),'An unapproved conflict cannot change the local project');
const result=f.api.restoreSnapshot(id,remote,{allowReplace:true});
assert(result.changed&&result.backupId,'A different local snapshot must be archived');
assert(eq(f.api.projectSnapshot(id),remote),'The original project ID must contain the cloud snapshot');
assert(eq(f.api.projectSnapshot(result.backupId),local),'The archive must retain every local project record');
const registry=JSON.parse(f.rawGet(f.registryKey));
assert(registry.find(p=>p.id===result.backupId&&p.recoveryBackupOf===id));
assert.strictEqual(f.api.restoreSnapshot(id,remote).changed,false,'Identical cloud copies must not create new archives');
const other='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
assert.strictEqual(f.api.restoreSnapshot(other,remote).created,true);
assert(eq(f.api.projectSnapshot(other),remote));
const wrong={...remote,fc_active:'INVALID'};
assert.throws(()=>f.api.restoreSnapshot(id,wrong),/incompatible|inválida/);
assert(eq(f.api.projectSnapshot(id),remote),'Invalid cloud data must not overwrite local data');
const second=fixture('ownerB');
assert.strictEqual(second.rawGet(second.ns(id,second.draftKey)),null,'Local project data must be account-scoped');
assert(source.includes('¿Recuperar la nube y conservar una copia local independiente'));
assert(source.includes("dirty=false;\n       location.reload();"),'Recovery must reload without a stale draft save');
assert(source.includes("table.select('revision,records').eq('id',current).maybeSingle()"),'Cloud writes require readback');
console.log('H01 cloud conflict recovery: 7 validations OK');
