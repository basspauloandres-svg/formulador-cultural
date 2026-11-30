const {test,expect}=require('@playwright/test');
test('S06 acceptance and S07 transfer, synthetic local fixture',async({page})=>{
 const url=process.env.FC_E2E_URL||'http://127.0.0.1:8765';
 const origin=new URL(url).origin;
 if(!['127.0.0.1','localhost'].includes(new URL(url).hostname)) throw Error('Local only');
 await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 await page.goto(url,{waitUntil:'domcontentloaded'});
 await page.locator('#vtContinueTop').click();
 await page.evaluate(()=>{window.fcGetVesterPreparedProblems=()=>['A','B','C'].map(id=>({id,text:'Situación sintética '+id}));});
 await page.locator('#guidedJourney .guided-subsection[data-code="S06"]').click();
 const wizard=page.locator('#vesterWizard');
 await expect(wizard).toBeVisible();
 for(const id of ['A','B','C']) await wizard.locator('[data-problem="'+id+'"]').check();
 await wizard.locator('#startVester').click();
 await wizard.locator('[data-score="2"]').click();
 await expect(wizard.locator('#vesterProgress')).toContainText('1 de 6');
 await wizard.locator('#calcVester').click();
 const warning=wizard.locator('#vesterBody .vester-warning');
 await expect(warning).toContainText('Faltan 5 comparaciones');
 await expect(warning).toBeVisible();
 await expect(warning).toBeInViewport();
 await warning.locator('#goMissing').click();
 await expect(wizard.locator('.step-kicker')).toHaveText('Comparación 2 de 6');
 const scores=[2,3,0,2,1];
 for(let i=0;i<scores.length;i++){
   await wizard.locator('[data-score="'+scores[i]+'"]').click();
   if(i<scores.length-1) await wizard.locator('#vesterNext').click();
 }
 await expect(wizard.locator('#vesterProgress')).toContainText('6 de 6');
 await wizard.locator('#calcVester').click();
 await expect(wizard.locator('.vester-results article')).toHaveCount(3);
 await expect(wizard.locator('.vester-results')).toBeVisible();
 const v=await page.evaluate(()=>JSON.parse(localStorage.getItem('formulador-cultural-vester-v1')));
 expect(Object.fromEntries(Object.entries(v.relations).map(([k,r])=>[k,r.score]))).toEqual({'A>B':2,'B>A':2,'A>C':3,'C>A':0,'B>C':2,'C>B':1});
 await expect(page.locator('#simpleCausalFlow')).toBeVisible();
 for(let i=0;i<3;i++){
   await page.locator('#simpleCausalFlow [data-answer][data-value="association"]').click();
   if(i<2) await page.locator('#scNext').click();
 }
 const confirmed=await page.evaluate(()=>JSON.parse(localStorage.getItem('formulador-cultural-causal-validation-v1')).variables.filter(v=>v.status==='confirmed').map(v=>v.id).sort());
 expect(confirmed).toEqual(['A','B','C']);
 await page.locator('#scContinue').click();
 await expect(page.locator('#counter')).toContainText('S07');
 for(const id of confirmed){
   const card=page.locator('#simpleTreeFlow .st-central-list article').filter({hasText:'Situación sintética '+id});
   await expect(card.getByRole('button',{name:'Elegir esta situación'})).toBeVisible();
 }
 await page.locator('details.st-technical > summary').click();
 const bridge=page.locator('#causalBridgeSummary');
 await expect(bridge).toBeVisible();
 await expect(bridge.locator('.causal-bridge-vars li')).toHaveText(confirmed.map(id=>'Situación sintética '+id));
 const nodes=await page.evaluate(()=>JSON.parse(localStorage.getItem('formulador-cultural-problem-tree-v1')).nodes.filter(n=>n.origin==='S06_VALIDATION'&&!n.stale).map(n=>n.id).sort());
 expect(nodes).toEqual(confirmed);
});
