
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
