
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const window={};
vm.runInNewContext(fs.readFileSync(path.join(root,'semantic_writing.js'),'utf8'),{window});
const writing=window.fcWriting;
const base={linkedType:'Actividad',indicator:'Número de talleres realizados',formula:'Conteo de talleres realizados',unidad:'talleres',lineaBase:0,meta:'30 talleres',medioVerificacion:'Actas',periodicidad:'Mensual',responsable:'Coordinación',plazo:'Al cierre'};
const cases=[
 ['conteo válido',{},true],
 ['fórmula vacía semánticamente',{formula:'%'},false],
 ['fórmula porcentual',{formula:'(Ejecutado / programado) × 100'},false],
 ['meta porcentual',{meta:'100 %'},false],
 ['línea base porcentual',{lineaBase:'0%'},false],
 ['porcentaje válido',{indicator:'Porcentaje de talleres realizados',formula:'(Talleres realizados / talleres previstos) × 100',unidad:'%',lineaBase:'0%',meta:'100%'},true],
 ['dato pendiente',{meta:'[POR VERIFICAR]'},false],
 ['personas frente a fondos',{indicator:'Número de personas remuneradas',formula:'(Fondos realizados / 1) × 100',unidad:'personas',meta:'un fondo / 100 %'},false]
];
for(const [label,patch,expected] of cases)assert.equal(writing.indicatorQuality({...base,...patch}).ok,expected,label);
const source='Realizar 10 talleres de música';
const templates=writing.indicatorBattery(source,'Actividad');
const original=templates.find(x=>x.indicatorFamily==='cumplimiento');
assert.ok(writing.indicatorFieldAssist(source,'Actividad','cumplimiento',{},original).formula);
const changed=writing.indicatorFieldAssist(source,'Actividad','cumplimiento',{},base);
assert.equal(changed.formula,undefined);assert.equal(changed.meta,undefined);
assert.match(original.lineaBase,/0 %/);
assert.equal(templates.find(x=>x.indicatorFamily==='participacion').formula,'Total de asistencias registradas / número de actividades realizadas');
// Isolate the production transition without mounting the browser.
const completion=fs.readFileSync(path.join(root,'completion.js'),'utf8');
const start=completion.indexOf('function updateIndicatorTechnicalField('),end=completion.indexOf('function bindS12(s){',start);
assert.ok(start>=0&&end>start);
const update=vm.runInNewContext(completion.slice(start,end)+'\nupdateIndicatorTechnicalField',{indicatorQuality:writing.indicatorQuality});
for(const [before,after,expected] of [['10','30',false],['[POR VERIFICAR]','30',true],['10','10',true],[0,'2',false]]){
 const x={...base,meta:before,confirmed:true};update(x,'meta',after);assert.equal(x.confirmed,expected);
}
console.log('S12: 8 quality cases, 2 assistance cases, 2 template checks, 4 approval transitions PASS');

const document={querySelector:()=>null,createElement:()=>({}),head:{appendChild(){}},body:{}};
class MutationObserver{observe(){}}
let inds=[{...base,id:'i1',linkedId:'a1',confirmed:true}];
let budgets=[{id:'b1',activityId:'a1',confirmed:true,unit:'Taller',quantity:30,frequency:15,description:'Propios'}];
window.fcGetProjectSnapshot=()=>({sections:{S04:{}},derived:{indicators:inds,activities:[{id:'a1',confirmed:true,text:'Realizar talleres'}],budget:budgets,budget_state:{activityStatus:{a1:'cost'}}}});
vm.runInNewContext(fs.readFileSync(path.join(root,'coherence_engine.js'),'utf8'),{window,document,MutationObserver});
const status=label=>window.fcGetCoherenceReport().checks.find(x=>x.label===label).status;
const dim='Compatibilidad dimensional de indicadores',technical='Fichas técnicas de indicadores',equivalent='Metas de indicadores equivalentes',potential='Metas potencialmente divergentes',resource='Metas y cantidades de recursos comparables';
assert.equal(status(dim),'COHERENTE');
inds=[{...inds[0],formula:'%'}];
assert.equal(status(dim),'REQUIERE AJUSTE');
assert.equal(status(technical),'COHERENTE CON DATOS PENDIENTES');
assert.equal(window.fcGetTraceabilityRows().find(x=>x.ID==='i1').Estado,'REQUIERE AJUSTE');
inds=[{...base,id:'i1',linkedId:'a1',confirmed:true},{...base,id:'i2',linkedId:'a1',confirmed:true,meta:'10 talleres'}];
assert.equal(status(equivalent),'REQUIERE AJUSTE');
inds[1].formula='Conteo de talleres con asistencia';
assert.equal(status(potential),'REQUIERE AJUSTE');
inds=inds.slice(0,1);
assert.equal(status(resource),'REQUIERE AJUSTE');
budgets[0].frequency=1;assert.equal(status(resource),'COHERENTE');
budgets[0].unit='refrigerios';assert.equal(status(resource),'AÚN NO EVALUABLE');
budgets[0].unit='Taller';budgets[0].confirmed=false;assert.equal(status(resource),'AÚN NO EVALUABLE');
delete window.fcWriting;assert.equal(status(dim),'AÚN NO EVALUABLE');
console.log('S12-S16: 11 logical integration assertions PASS');

const contextualCases=[
 ['Mejora verificable de la capacidad económica de las familias para costear transporte y materiales educativos y artísticos','Resultado','familias','%'],
 ['Fondo de remuneración mensual creado y contratos de prestación de servicios formalizados para sabedores tradicionales','Resultado','personas','personas'],
 ['Incrementar la participación de niñas, niños y jóvenes en actividades estructuradas durante su tiempo libre, con acompañamiento adulto en los sectores de bajamar de Tumaco','Objetivo','niñas, niños y jóvenes','personas']
];
for(const [source,type,fragment,unit] of contextualCases){
 const x=writing.indicatorBattery(source,type)[0];
 assert.ok(x.indicator.includes(fragment));
 assert.equal(x.unidad,unit);
 assert.equal(x.meta,'[POR VERIFICAR]');
 assert.equal(x.lineaBase,'[POR VERIFICAR]');
 assert.equal(writing.indicatorDimensionalIssues(x).length,0);
}
console.log('S12 contextual proposals: 3 cases PASS');

for(const [formula,expected] of [
 ['(Talleres realizados / 0) × 100',true],
 ['(Talleres realizados / 0.00) × 100',true],
 ['(Talleres realizados / 10) × 100',false],
 ['(Talleres realizados / talleres previstos) × 100',false],
 ['(Talleres realizados / 0,5) × 100',false]
]){
 const issues=writing.indicatorDimensionalIssues({indicator:'Porcentaje de talleres realizados',unidad:'%',formula});
 assert.equal(issues.some(x=>x.includes('denominador igual a cero')),expected);
}
const measurementCases=[
 ['Número de talleres','Conteo de talleres','talleres','30 talleres','CONTEO',false],
 ['Porcentaje de familias con mejora','(Familias con mejora / familias valoradas) × 100','%','120 %','PROPORCION',true],
 ['Incremento porcentual de participantes','(Final − inicial) / inicial × 100','%','150 %','VARIACION_RELATIVA',false],
 ['Variación del número de participantes','Final − inicial','personas','20 personas','VARIACION_ABSOLUTA',false],
 ['Promedio de asistentes por taller','Asistencias / talleres','personas por taller','15','PROMEDIO',false],
 ['Puntaje de calidad según rúbrica','Valoración con rúbrica','puntos','4','VALORACION',false],
 ['Porcentaje de talleres realizados respecto de los programados','Realizados / programados × 100','%','120 %','PROPORCION',false],
 ['Nivel de logro','Criterio acordado','nivel','alto','INDETERMINADO',false]
];
for(const [indicator,formula,unidad,meta,kind,bad] of measurementCases){
 const x={indicator,formula,unidad,meta};
 assert.equal(writing.indicatorMeasurementType(x),kind);
 assert.equal(!!writing.indicatorDimensionalIssues(x).length,bad);
}
console.log('S12 mathematical validity and measurement classification: 13 cases PASS');

const tumor=JSON.parse(fs.readFileSync(path.join(root,'e2e','fixtures','s12-tumaco-document-indicators.json'),'utf8'));
const flagged=tumor.items.filter(x=>writing.indicatorDimensionalIssues(x).length).map(x=>x.id);
assert.deepEqual(flagged,['I01','I02','I03','I05','I06','I07','I08','I09','I11','I12','I13','I14','I15']);
const semanticNegativeControls=[
 {indicator:'Porcentaje de familias con mejora',formula:'Familias con mejora / familias valoradas × 100',unidad:'%',lineaBase:'0 %',meta:'80 %'},
 {indicator:'Porcentaje de jóvenes que participan',formula:'Jóvenes que participan / jóvenes elegibles × 100',unidad:'%',lineaBase:'[POR VERIFICAR]',meta:'80 %'},
 {indicator:'Porcentaje de criterios de avance cumplidos',formula:'Criterios de avance cumplidos / criterios de avance definidos × 100',unidad:'%',lineaBase:'0%',meta:'100%'}
];
for(const x of semanticNegativeControls)assert.equal(writing.indicatorDimensionalIssues(x).length,0);
console.log('S12 Tumaco document: 15 cases and 3 negative controls PASS');

const cross=JSON.parse(fs.readFileSync(path.join(root,'e2e','fixtures','s12-cross-disciplinary-indicators.json'),'utf8'));
for(const x of cross.items)assert.equal(!!writing.indicatorDimensionalIssues(x).length,x.expected,x.id);
console.log('S12 cross-disciplinary challenge: 12 cases PASS');

const rsStart=completion.indexOf('function indicatorProposal('),rsEnd=completion.indexOf('function sync(',rsStart);
assert.ok(rsStart>=0&&rsEnd>rsStart);
const rsCode=completion.slice(rsStart,rsEnd).replace(/function indicatorSources\(\)\{[\s\S]*?\n\}/,'function indicatorSources(){return confirmedActivities()}');
let rsState={items:[],sourceSignature:'initial'};
let rsSources=[{type:'Actividad',source:{id:'a',text:'Realizar talleres'}}];
const rsWindow={fcWriting:{indicatorBattery:()=>[{indicatorFamily:'cumplimiento',indicator:'Porcentaje de talleres',verificationSuggestions:['Actas']}],isPlaceholder:v=>String(v).startsWith('[POR')}};
const reconcile=vm.runInNewContext(rsCode+'\nensureS12',{
 window:rsWindow,read:()=>rsState,write:(_,v)=>{rsState=JSON.parse(JSON.stringify(v))},
 indicatorQuality:()=>({ok:true}),confirmedActivities:()=>rsSources,draft:{}
});
reconcile();
const principal=rsState.items[0];
Object.assign(principal,{indicator:'Número de talleres',confirmed:true,meta:'30 talleres',formula:'Conteo',unidad:'talleres',verificationSuggestions:['Registro propio']});
const originalId=principal.id;
rsSources.push({type:'Actividad',source:{id:'b',text:'Crear archivo'}});
let current=reconcile().items.find(x=>x.id===originalId);
assert.equal(current.meta,'30 talleres');assert.equal(current.confirmed,true);assert.equal(current.verificationSuggestions[0],'Registro propio');
rsSources[0].source.text='Realizar encuentros';
current=reconcile().items.find(x=>x.id===originalId);
assert.equal(current.confirmed,false);assert.equal(current.meta,'30 talleres');assert.equal(current.verificationSuggestions[0],'Registro propio');
rsState.items.push({...current,id:'custom-a',indicatorId:'custom-a',indicatorFamily:'personalizado',meta:'15 talleres',confirmed:true});
rsSources=rsSources.filter(x=>x.source.id!=='a');
let restoredState=reconcile();
assert.equal(restoredState.items.some(x=>x.linkedId==='a'),false);
assert.equal(restoredState.staleItems.filter(x=>x.linkedId==='a').length,2);
rsSources.push({type:'Actividad',source:{id:'c',text:'Realizar encuentros'}});
restoredState=reconcile();
assert.equal(restoredState.items.some(x=>x.id===originalId||x.id==='custom-a'),false);
rsSources.push({type:'Actividad',source:{id:'a',text:'Realizar encuentros'}});
restoredState=reconcile();
const recovered=restoredState.items.filter(x=>x.linkedId==='a');
assert.equal(recovered.length,2);
assert.equal(recovered.find(x=>x.id===originalId).meta,'30 talleres');
assert.equal(recovered.find(x=>x.id==='custom-a').meta,'15 talleres');
assert.equal(recovered.every(x=>!x.confirmed&&!x.stale&&x.verificationStatus==='REQUIERE_REVISIÓN'),true);
assert.equal(restoredState.staleItems.filter(x=>x.restoredAt).length,2);
assert.equal(reconcile().items.filter(x=>x.linkedId==='a').length,2);
console.log('S12 source continuity: 3 transitions and 4 archival recovery scenarios PASS');

const delStart=completion.indexOf('function archiveIndicatorsForDeletedActivity('),delEnd=completion.indexOf('function ensureS12()',delStart);
assert.ok(delStart>=0&&delEnd>delStart);
let deletionState={items:[{id:'i1',linkedType:'Actividad',linkedId:'a',confirmed:true,meta:'30'},{id:'i2',linkedType:'Resultado',linkedId:'a',confirmed:true,meta:'15'}],staleItems:[]};
let deletionWrites=0,deletionSyncs=0;
const deleteLinked=vm.runInNewContext(completion.slice(delStart,delEnd)+'\narchiveIndicatorsForDeletedActivity',{
 read:()=>deletionState,write:(_,v)=>{deletionState=JSON.parse(JSON.stringify(v));deletionWrites++},sync:()=>{deletionSyncs++}
});
assert.equal(deleteLinked('a'),1);
assert.equal(deletionState.items.length,1);
assert.equal(deletionState.items[0].id,'i2');
assert.equal(deletionState.staleItems[0].meta,'30');
assert.equal(deletionState.staleItems[0].confirmed,false);
assert.equal(deletionState.staleItems[0].previouslyConfirmed,true);
assert.equal(deleteLinked('a'),0);
assert.equal(deletionWrites,1);assert.equal(deletionSyncs,1);
deletionState={items:[{id:'last',linkedType:'Actividad',linkedId:'last-a',meta:0,confirmed:true}],staleItems:[]};
assert.equal(deleteLinked('last-a'),1);
assert.equal(deletionState.items.length,0);
assert.equal(deletionState.staleItems[0].meta,0);
assert.equal(deleteLinked(''),0);
console.log('S12 explicit deletion: 4 scenarios PASS');

window.fcWriting=writing;
const scStart=completion.indexOf('function indicatorScheduleSuggestions('),scEnd=completion.indexOf('function indicatorResolutionHint(',scStart);
const scheduleDraft={S13:{schedule_state:{items:[{activityId:'a1',confirmed:true,responsible:'Ana',endDate:'2027-01-10',frequency:'Una vez'}]}}};
let scheduleWrites=0;
const reconcileSchedule=vm.runInNewContext(completion.slice(scStart,scEnd)+'\nreconcileIndicatorsFromSchedule',{
 draft:scheduleDraft,write:()=>scheduleWrites++,sync:()=>{},confirmedActivities:()=>[],indicatorQuality:writing.indicatorQuality
});
const scheduleIndicator={...base,id:'schedule-i',linkedId:'a1',activityId:'a1',confirmed:true,responsable:'Ana',plazo:'2027-01-10',periodicidad:'Al cierre de la actividad',provenanceDetails:{responsable:{source:'S13',value:'Ana'},plazo:{source:'S13',value:'2027-01-10'},periodicidad:{source:'S13',value:'Al cierre de la actividad'}}};
const scheduleState={items:[scheduleIndicator]};
reconcileSchedule(scheduleState);assert.equal(writing.indicatorQuality(scheduleIndicator).ok,true);
scheduleDraft.S13.schedule_state.items[0].confirmed=false;
reconcileSchedule(scheduleState);assert.equal(Object.keys(scheduleIndicator.scheduleConflicts).length,3);assert.equal(scheduleIndicator.responsable,'Ana');assert.equal(scheduleIndicator.confirmed,true);
const priorWrites=scheduleWrites;reconcileSchedule(scheduleState);assert.equal(scheduleWrites,priorWrites);
Object.assign(scheduleDraft.S13.schedule_state.items[0],{confirmed:true,responsible:'Beatriz'});
reconcileSchedule(scheduleState);assert.deepEqual(Object.keys(scheduleIndicator.scheduleConflicts),['responsable']);assert.equal(scheduleIndicator.scheduleConflicts.responsable.current,'Beatriz');assert.equal(scheduleIndicator.technicalStatus,'PENDIENTE');
inds=[scheduleIndicator];assert.equal(status('Datos de indicadores derivados del cronograma'),'REQUIERE AJUSTE');assert.equal(status(technical),'COHERENTE CON DATOS PENDIENTES');
update(scheduleIndicator,'responsable','Beatriz');reconcileSchedule(scheduleState);assert.equal(Object.keys(scheduleIndicator.scheduleConflicts).length,0);assert.equal(status('Datos de indicadores derivados del cronograma'),'COHERENTE');assert.equal(writing.indicatorQuality(scheduleIndicator).ok,true);
console.log('S12-S13-S16: 6 schedule reconciliation scenarios PASS');
