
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
