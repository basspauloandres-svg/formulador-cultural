// Synthetic state-level integration fixture; no real projects, AI, cloud or fabricated evidence claims.
const {chromium}=require('@playwright/test');
const assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch();try{
 const page=await browser.newPage({reducedMotion:'reduce'});
 page.setDefaultTimeout(10000);
 await page.route('**/*',r=>{const u=new URL(r.request().url());return u.origin==='http://127.0.0.1:8765'||u.hostname==='cdn.jsdelivr.net'?r.continue():r.abort()});
 await page.goto('http://127.0.0.1:8765/',{waitUntil:'domcontentloaded'});
 await page.locator('#vtContinueTop').click();
 const initial=await page.evaluate(()=>{
  const c={id:'C',zone:'central',text:'Baja participación cultural',origin:'S05',reviewed:true},d={id:'D',zone:'direct_cause',text:'Escasa oferta de talleres',parentId:'C',origin:'S05',reviewed:true};
  const objectives=[c,d].map(n=>({...n,sourceText:n.text,text:n.id==='C'?'Incrementar la participación cultural':'Ampliar la oferta de talleres',confirmed:true}));
  const indicator=(id,type,linkedId)=>({id,linkedType:type,linkedId,activityId:type==='Actividad'?linkedId:'',indicator:'Participación registrada',formula:'Conteo de registros',unidad:'Personas',lineaBase:'0',meta:'10',medioVerificacion:'Registro sintético',periodicidad:'Mensual',responsable:'Equipo QA',plazo:'Diciembre',selected:true,confirmed:true,definitionStatus:'DEFINIDO',technicalStatus:'COMPLETA'});
  const targets=['cause:D','result:R','activity:A'].map(id=>({id}));
  Object.assign(draft,{
   S01:{nombre_del_proyecto:'QA integral — caso sintético',municipio:'Municipio de prueba'},
   S02:{territorio_o_lugar_de_intervencion:'Territorio hipotético'},
   S03:{poblacion_afectada:'Participantes hipotéticos'},
   S04:{evidencia_disponible:'Registro simulado, exclusivamente para pruebas'},
   S05:{situaciones_observables:'Dos situaciones de prueba',vester_preparation_v2:{items:[{id:'C',confirmed:true,status:'ready'},{id:'D',confirmed:true,status:'ready'}]}},
   S06:{vester_state:{selected:[{id:'C'},{id:'D'}],relations:{'C>D':{score:0},'D>C':{score:3}}}},
   S07:{tree_state:{nodes:[c,d]}},
   S08:{enunciado:c.text},
   S09:{objectives_state:{items:objectives}},
   S10:{completion_state:{items:[{id:'ALT',sourceIds:['D'],text:'Talleres comunitarios',selected:true,confirmed:true}]}},
   S11:{results_state:{items:[{id:'R',objectiveId:'D',text:'Oferta cultural ampliada',confirmed:true}]},completion_state:{items:[{id:'A',objectiveId:'D',resultId:'R',text:'Realizar talleres',confirmed:true}]}},
   S12:{completion_state:{items:[indicator('I1','Actividad','A'),indicator('I2','Resultado','R'),indicator('I3','Objetivo','C')]}},
   S13:{schedule_state:{items:[{id:'SCH',activityId:'A',confirmed:true,startDate:'2026-12-01',endDate:'2026-12-02',responsible:'Equipo QA',dependencyIds:[]}]}},
   S14:{budget_state:{activityStatus:{A:'nocost'},items:[]}},
   S15:{risk_state:{targets,assessments:Object.fromEntries(targets.map(t=>[t.id,'no'])),items:[]}},
   S16:{}
  });
  localStorage.setItem(storeKey,JSON.stringify(draft));
  const withoutEvidence=window.fcGetReviewSnapshot();
  window.fcGetEvidenceRecords=()=>[{id:'QA-E1',title:'Registro sintético de prueba',verification_status:'verificada'}];
  const review=window.fcGetReviewSnapshot();
  return {ready:review.ready,withoutEvidence:withoutEvidence.ready,states:review.states,checks:review.coh.checks,integrity:window.fcGetProjectIntegrityReport(),pending:review.absenceCount};
 });
 console.log('INTEGRAL_INITIAL',JSON.stringify(initial));
 assert.equal(initial.withoutEvidence,false,'Structured evidence is required');
 assert.equal(initial.ready,true,'Synthetic complete state must be reviewable');
 await page.locator('#guidedJourney [data-code="S16"]').click();
 const pendingPanel=page.locator('.review-actions');
 await pendingPanel.getByText('No hay pendientes concretos en indicadores', {exact:false}).waitFor();
 await page.locator('#confirmReview').check();
 await page.locator('#saveReview').click();
 await page.waitForFunction(()=>window.fcSectionStatus('S16')==='complete');
 assert.equal(await page.evaluate(()=>window.fcGetDocumentStatus()),'Proyecto maestro revisado');
 const persisted=await page.evaluate(()=>JSON.parse(localStorage.getItem(storeKey)).S16.review_state.confirmed);
 assert.equal(persisted,true);
 // A later edit must revoke review and professional document status.
 await page.locator('#guidedJourney [data-code="S01"]').click();
 await page.locator('#nombre_del_proyecto').fill('QA integral — editado desde el formulario');
 await page.locator('#save').click();
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>draft.S01?.nombre_del_proyecto==='QA integral — editado desde el formulario');
 const invalidated=await page.evaluate(()=>[window.fcReviewApprovalCurrent(),window.fcSectionStatus('S16'),window.fcGetDocumentStatus()]);
 assert.deepEqual(invalidated,[false,'progress','Proyecto en revisión']);
 console.log('INTEGRAL_CLOSURE_PASS');

 // W02. Start from a project with records in all sections and evidence in the local register.
 const original=await page.evaluate(()=>{
  const evidenceKey='vt-staging-evidence-v1';
  localStorage.setItem(evidenceKey,JSON.stringify([{id:'qa-integral-evidence',title:'Soporte sintético del proyecto original'}]));
  return {id:window.fcLocalProjectId(),sections:JSON.parse(localStorage.getItem(storeKey)),evidence:localStorage.getItem(evidenceKey)};
 });
 await page.locator('#h01New').click();
 await page.waitForFunction(id=>typeof draft!=='undefined'&&window.fcLocalProjectId()!==id,original.id);
 assert.match(await page.locator('#h01ActiveProject').innerText(),/0\/16 secciones con registro/);
 for(let i=1;i<=16;i++){
  const code='S'+String(i).padStart(2,'0');
  const target=page.locator(`#guidedJourney [data-code="${code}"]`);
  if(code==='S08'){
   const warning=page.waitForEvent('dialog').then(async dialog=>{
    assert.match(dialog.message(),/Confirma el árbol de problemas/);
    await dialog.dismiss();
   });
   await Promise.all([warning,target.click()]);
   assert.equal(await page.evaluate(()=>active),'S07');
   // Provide a reviewed synthetic tree so the participant can confirm the protected transition.
   await page.evaluate(()=>{
    draft.S07={tree_state:{nodes:[
     {id:'QA-C',zone:'central',text:'Problema sintético',reviewed:true},
     {id:'QA-D',zone:'direct_cause',text:'Causa sintética',parentId:'QA-C',reviewed:true},
    ]}};
   });
   const confirmation=page.waitForEvent('dialog').then(async dialog=>{
    assert.equal(dialog.type(),'confirm');
    await dialog.accept();
   });
   await Promise.all([confirmation,target.click()]);
  }else{
   await target.click();
  }
  await page.waitForFunction(expected=>active===expected,code,{timeout:5000}).catch(async error=>{
   throw new Error("Navegación a "+code+" dejó activa "+await page.evaluate(()=>active),{cause:error});
  });
  const fields=await page.locator('#fields [data-field]').evaluateAll(elements=>elements.map(element=>element.value));
  assert.ok(fields.every(value=>!value.trim()),`${code} inherited a form value`);
 }
 assert.equal(await page.evaluate(()=>window.fcReviewApprovalCurrent()),false);
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('vt-staging-evidence-v1')||'[]')),[]);
 await pendingPanel.getByText('Completa las secciones pendientes para continuar con la revisión.').waitFor();
 assert.equal(await pendingPanel.getByText('No hay pendientes concretos en indicadores', {exact:false}).count(),0);
 await pendingPanel.getByRole('button',{name:'Ir a S01'}).click();
 await page.waitForFunction(()=>active==='S01');
 await page.locator('#nombre_del_proyecto').fill('QA revisión con solo S01');
 await page.locator('#save').click();
 await page.locator('#guidedJourney [data-code="S16"]').click();
 await pendingPanel.getByRole('button',{name:'Ir a S02'}).click();
 await page.waitForFunction(()=>active==='S02');
 console.log('S16_INCOMPLETE_PROJECT_GUIDANCE_PASS');
 const secondaryId=await page.evaluate(()=>window.fcLocalProjectId());
 const contextField=page.locator('#territorio_o_lugar_de_intervencion');
 await contextField.fill('Villamaría · contexto sintético independiente');

 await page.locator('#h01ProjectSelect').selectOption(original.id);
 await page.locator('#h01Continue').click();
 await page.waitForFunction(id=>typeof draft!=='undefined'&&window.fcLocalProjectId()===id,original.id);
 const restored=await page.evaluate(()=>({sections:JSON.parse(localStorage.getItem(storeKey)),evidence:localStorage.getItem('vt-staging-evidence-v1')}));
 for(let i=1;i<=16;i++){
  const code='S'+String(i).padStart(2,'0');
  assert.deepEqual(restored.sections[code],original.sections[code],`${code} of the original changed`);
 }
 assert.equal(restored.evidence,original.evidence);
 await page.locator('#h01ProjectSelect').selectOption(secondaryId);
 await page.locator('#h01Continue').click();
 await page.waitForFunction(id=>typeof active!=='undefined'&&typeof draft!=='undefined'&&window.fcLocalProjectId?.()===id&&active==='S02',secondaryId);
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForFunction(id=>typeof active!=='undefined'&&typeof draft!=='undefined'&&window.fcLocalProjectId?.()===id&&active==='S02',secondaryId);
 assert.equal(await contextField.inputValue(),'Villamaría · contexto sintético independiente');
 assert.equal(await page.evaluate(()=>draft.S01.nombre_del_proyecto),'QA revisión con solo S01');
 await page.locator('#h01ProjectSelect').selectOption(original.id);
 await page.locator('#h01Continue').click();
 await page.waitForFunction(id=>typeof active!=='undefined'&&typeof draft!=='undefined'&&window.fcLocalProjectId?.()===id&&active==='S01',original.id);
 console.log('H01_SECTION_AND_DRAFT_RESUME_PASS');
 console.log('W02_NEW_PROJECT_ALL_SECTIONS_ISOLATED_PASS');
 // Feed Vester the boundary contract from approved S05 situations, then use its actual controls.
 await page.evaluate(()=>{
  window.fcGetVesterPreparedProblems=()=>[{id:'VA',text:'Oferta insuficiente'},{id:'VB',text:'Baja participación'},{id:'VC',text:'Ensayos interrumpidos'}];
  draft.S06={};
 });
 await page.locator('#guidedJourney [data-code="S06"]').click();
 for(const id of ['VA','VB','VC'])await page.locator('[data-problem="'+id+'"]').check();
 await page.locator('#startVester').click();
 const scores=[3,1,2,0,3,1];
 for(let i=0;i<scores.length;i++){
  await page.locator('[data-score="'+scores[i]+'"]').click();
  if(i===0){
   await page.locator('#calcVester').click();
   await page.getByText('Faltan 5 comparaciones.').waitFor();
   await page.locator('#goMissing').click();
  }else if(i<scores.length-1)await page.locator('#vesterNext').click();
 }
 const prior=page.locator('.sc-prior');
 if(await prior.count() && !(await prior.evaluate(el=>el.open)))await prior.locator('summary').click();
 await page.locator('#showMatrix').click();
 const cells=await page.locator('.vester-matrix tbody tr').evaluateAll(rows=>rows.map(row=>Array.from(row.querySelectorAll('td'),td=>td.textContent)));
 assert.deepEqual(cells,[['—','3','2'],['1','—','3'],['0','1','—']]);
 await page.locator('#calcVester').click();
 const totals=await page.locator('.vester-results article').evaluateAll(rows=>rows.map(row=>Array.from(row.querySelectorAll('p b'),b=>Number(b.textContent))));
 assert.deepEqual(totals,[[5,1],[4,4],[1,5]]);
 console.log('VESTER_DIRECTION_AND_TOTALS_PASS');
 await page.locator('#guidedJourney [data-code="S12"]').click();
 const definition=page.locator('#completionS12 .proposal-box textarea');
 await definition.fill('');
 await page.keyboard.type('Talleres realizados');
 assert.equal(await definition.inputValue(),'Talleres realizados');
 const key=await definition.getAttribute('data-ind-field');
 const id=key.split(':')[0];
 const meta=page.locator('.indicator-card > .completion-grid [data-ind-field="'+id+':meta"]');
 await meta.fill('');
 await page.keyboard.type('35');
 assert.equal(await meta.inputValue(),'35');
 await page.locator('[data-ind-confirm="'+id+'"]').click();
 await page.waitForFunction(id=>draft.S12.completion_state.items.some(i=>i.id===id&&i.confirmed&&i.meta==='35'),id);
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForFunction(id=>draft.S12.completion_state.items.some(i=>i.id===id&&i.confirmed&&i.meta==='35'),id);
 console.log('S12_KEYBOARD_APPROVAL_RELOAD_PASS');
 await page.locator('#guidedJourney [data-code="S11"]').click();
 await page.getByText('Redactar desde mi propia idea',{exact:true}).click();
 const idea=page.getByRole('textbox',{name:'Tu idea'});
 const prepare=page.getByRole('button',{name:'Preparar mi actividad'});
 await idea.fill('');
 assert.equal(await prepare.isEnabled(),false);
 await idea.pressSequentially('   ');
 assert.equal(await prepare.isEnabled(),false);
 await idea.pressSequentially('Reservar');
 assert.equal(await prepare.isEnabled(),true);
 assert.equal(await idea.evaluate(el=>el===document.activeElement),true);
 await idea.press('Control+a');
 await idea.press('Backspace');
 assert.equal(await prepare.isEnabled(),false);
 await page.context().grantPermissions(['clipboard-read','clipboard-write']);
 const activityIdea='Reservar el salón de ensamble en Tumaco';
 await page.evaluate(text=>navigator.clipboard.writeText(text),activityIdea);
 await idea.press('Control+v');
 await page.waitForFunction(text=>document.activeElement?.value===text,activityIdea);
 assert.equal(await prepare.isEnabled(),true);
 await prepare.click();
 assert.match(await page.getByRole('textbox',{name:'Actividad',exact:true}).inputValue(),/reservar.+ensamble/i);
 assert.equal(await page.getByRole('button',{name:'Aprobar esta actividad'}).isVisible(),true);
 console.log('S11_ACTIVITY_INPUT_AND_PASTE_PASS');

 // Regression: five independent approvals for the same confirmed result.
 const multiTexts=['Realizar seis talleres de ensamble','Organizar dos jornadas de práctica instrumental','Preparar materiales de formación musical','Realizar una muestra musical comunitaria','Registrar la asistencia a los talleres'];
 const approved=[];
 const field=page.locator('[data-act-text]');
 for(let i=0;i<multiTexts.length;i++){
  if(i>0){
   await page.locator('#addAct').click();
   assert.equal(await field.evaluate(el=>el===document.activeElement),true,'New activity must receive keyboard focus');
   assert.equal(await page.locator('#s11AddStatus').innerText(),'Actividad nueva añadida.');
   const newId=await field.getAttribute('data-act-text');
   assert.ok(newId&&!approved.includes(newId),'Add must open a different activity');
   const typed='Tumaco';
   await page.keyboard.type(typed);
   assert.equal(await field.inputValue(),typed);
   const previousTexts=await page.evaluate(ids=>ids.map(id=>draft.S11.completion_state.items.find(a=>a.id===id)?.text),approved);
   assert.deepEqual(previousTexts,multiTexts.slice(0,i),'Typing into the new activity must preserve the previous activities');
  }
  await field.fill(multiTexts[i]);
  const button=page.locator('[data-act-confirm]');
  const activityId=await button.getAttribute('data-act-confirm');
  assert.ok(activityId&&!approved.includes(activityId),'Duplicate activity ID');
  await button.click();
  approved.push(activityId);
  const state=await page.evaluate(ids=>ids.map(id=>draft.S11.completion_state.items.find(a=>a.id===id)?.confirmed),approved);
  assert.deepEqual(state,approved.map(()=>true),'Independent approval failed at '+activityId);
 }
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForFunction(ids=>ids.every(id=>draft.S11?.completion_state?.items?.some(a=>a.id===id&&a.confirmed)),approved);
 const links=await page.evaluate(ids=>draft.S11.completion_state.items.filter(a=>ids.includes(a.id)).map(a=>[a.objectiveId,a.resultId]),approved);
 assert.equal(links.length,5);
 assert.ok(links.every(a=>a[0]&&a[1]&&a[0]===links[0][0]&&a[1]===links[0][1]));
 await page.locator('#guidedJourney [data-code="S13"]').click();
 await page.waitForFunction(ids=>ids.every(id=>draft.S13?.schedule_state?.items?.some(a=>a.activityId===id)),approved);
 await page.locator('#guidedJourney [data-code="S14"]').click();
 await page.waitForFunction(ids=>ids.every(id=>Object.hasOwn(draft.S14?.budget_state?.activityStatus||{},id)),approved);
 console.log('S11_FIVE_APPROVALS_RELOAD_S13_S14_PASS');

}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
