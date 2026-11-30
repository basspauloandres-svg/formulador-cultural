const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {resolve,dirname}=require('node:path');
const {chromium,expect}=require('@playwright/test');
const ui='http://127.0.0.1:8765', api='http://127.0.0.1:54321';
const key=process.env.VERTICE_TEST_SUPABASE_PUBLIC_KEY;
assert.equal(process.env.VERTICE_TEST_SUPABASE_URL,api);
assert.equal(process.env.VERTICE_AUTH_MODE,'isolated');
assert.ok(key);

async function account(){
 const login={email:'qa-'+randomUUID()+'@example.com',password:randomUUID()};
 const response=await fetch(api+'/auth/v1/signup',{method:'POST',
   headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(login)});
 assert.ok(response.ok,'Synthetic account signup failed: '+response.status);
 return login;
}
const button=(page,name)=>page.getByRole('button',{name,exact:true});
const go=(page,code)=>page.locator('#guidedJourney [data-code="'+code+'"]').click();
const cloud=page=>page.getByLabel('Proyectos en nube');
async function workspace(page){
 const skip=page.locator('#vtIntro button');
 if(await skip.isVisible())await skip.click();
 const welcome=page.locator('#vtContinueTop');
 if(await welcome.isVisible())await welcome.click();
 await expect(page.locator('#h01Projects')).toBeVisible();
}
async function login(page,identity){
 await page.goto(ui);
 await workspace(page);
 await page.locator('#email').fill(identity.email);
 await page.locator('#password').fill(identity.password);
 await page.locator('#passwordLoginBtn').click();
 await expect(page.locator('#logoutBtn')).toBeVisible({timeout:15000});
 await workspace(page);
}
async function save(page){
 await button(page,'Guardar en nube').click();
 await expect(page.getByText('Guardado en nube',{exact:true})).toBeVisible();
}
async function open(page,title){
 const option=cloud(page).locator('option').filter({hasText:title});
 await expect(option).toHaveCount(1);
 const id=await option.getAttribute('value');
 await cloud(page).selectOption(id);
 await button(page,'Continuar desde nube').click();
 await expect(page).toHaveURL(new RegExp('project='+id));
 await workspace(page);
}
(async()=>{
 const browser=await chromium.launch();
 try{
  const a=await account(), b=await account();
  const context=async()=>{
   const c=await browser.newContext({reducedMotion:'reduce'});
   await c.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.hostname==='cdn.jsdelivr.net'&&url.pathname.startsWith('/npm/@supabase/supabase-js@2')){
     return route.fulfill({path:resolve(dirname(require.resolve('@supabase/supabase-js')),'../umd/supabase.js'),contentType:'application/javascript'});
    }
    return [ui,api].includes(url.origin)?route.continue():route.abort();
   });
   return c;
  };
  const original=await context(), page=await original.newPage();
  await login(page,a);
  const titles=['Tumaco sintético QA','Segundo proyecto QA'];
  for(const [i,title] of titles.entries()){
   if(i){
    const previous=page.url();
    await button(page,'Nuevo proyecto').click();
    await expect.poll(()=>page.url()).not.toBe(previous);
    await workspace(page);
   }
   await go(page,'S01');
   await page.locator('#nombre_del_proyecto').fill(title);
   await go(page,'S02');
   await page.locator('#territorio_o_lugar_de_intervencion').fill('Contexto QA '+i);
   await save(page);
   await expect(cloud(page).locator('option').filter({hasText:title})).toHaveCount(1);
  }
  await page.locator('#logoutBtn').click();
  const second=await context(), recovered=await second.newPage();
  await login(recovered,a);
  for(const [i,title] of titles.entries()){
   await open(recovered,title);
   await expect(recovered.locator('#counter')).toContainText('S02');
   await expect(recovered.locator('#territorio_o_lugar_de_intervencion')).toHaveValue('Contexto QA '+i);
   await go(recovered,'S01');
   await expect(recovered.locator('#nombre_del_proyecto')).toHaveValue(title);
  }
  await second.setOffline(true);
  await recovered.locator('#nombre_del_proyecto').fill('Edición sin conexión');
  await button(recovered,'Guardar en nube').click();
  await expect(recovered.getByText(/Sincronización pendiente/).first()).toBeVisible();
  await expect(recovered.locator('#nombre_del_proyecto')).toHaveValue('Edición sin conexión');
  await second.setOffline(false);
  await save(recovered);
  const verification=await (await context()).newPage();
  await login(verification,a);
  await open(verification,'Edición sin conexión');
  await expect(verification.locator('#nombre_del_proyecto')).toHaveValue('Edición sin conexión');
  const foreign=await context(), outsider=await foreign.newPage();
  await login(outsider,b);
  await expect(cloud(outsider).locator('option')).toHaveCount(1);
  await expect(cloud(outsider).locator('option').filter({hasText:/Tumaco|Edición sin conexión/})).toHaveCount(0);
  console.log('PASS dos contextos Chromium, dos proyectos, última sección, edición sin conexión y recuperación por cuenta.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
