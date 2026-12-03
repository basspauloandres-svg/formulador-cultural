// Local Chromium regression. Seed only the synthetic prerequisites to S14 and S16.
const { chromium } = require('@playwright/test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');

async function run() {
  const origin = new URL(process.env.FC_E2E_URL || 'http://127.0.0.1:8771');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.origin === origin.origin || url.hostname === 'cdn.jsdelivr.net' ? route.continue() : route.abort();
    });
    await page.goto(origin.href, {waitUntil: 'domcontentloaded'});
    await page.locator('#vtContinueTop').click();
    await page.evaluate(() => {
      draft.S11 = {completion_state: {items: [
        {id: 'QA-A1', text: 'Realizar ensayos musicales en Tumaco', confirmed: true},
        {id: 'QA-A2', text: 'Organizar una reunión de seguimiento', confirmed: true},
      ]}};
      draft.S06 = {vester_state: {
        selected: [{id: 'P1', text: 'Situación uno'}, {id: 'P2', text: 'Situación dos'}],
        relations: {'P1>P2': {score: 0}},
      }};
      return window.fcNavigate('S14');
    });
    await page.locator('[data-budget-status="cost"]').click();
    const input = field => page.locator('[data-bi="' + field + '"]');
    async function fill(field, value) {
      await input(field).fill(value);
      await input(field).blur();
    }
    await fill('description', 'Transporte local');
    await fill('unitCost', '12.35');
    await fill('fundingSource', 'Recursos propios');
    assert.equal(await page.evaluate(() => fcGetBudgetSummarySnapshot().total), 0);
    assert.equal(await page.evaluate(() => fcGetBudgetSummarySnapshot().estimatedMonetary), 12.35);
    assert.equal(await page.evaluate(() => fcProjectReportHTML().includes('class="report-chart budget-chart"')), false);
    const rejected = page.waitForEvent('dialog');
    const click = page.locator('#confirmBudgetActivity').click();
    const warning = await rejected;
    assert.match(warning.message(), /soporte/i);
    await warning.dismiss();
    await click;
    await input('priceStatus').selectOption('quote');
    await fill('priceSource', 'Cotización sintética');
    await fill('priceDate', '2026-01-01');
    await page.locator('#confirmBudgetActivity').click();
    assert.equal(await page.evaluate(() => fcGetBudgetSummarySnapshot().total), 12.35);
    assert.match(await page.evaluate(() => fcProjectReportHTML()), /Distribución confirmada por actividad/);
    await fill('unitCost', '14.50');
    assert.equal(await page.evaluate(() => fcGetBudgetSummarySnapshot().total), 0);
    assert.equal(await page.evaluate(() => fcGetBudgetSummarySnapshot().estimatedMonetary), 14.5);
    await page.locator('#budNext').click();
    await page.locator('[data-budget-status="nocost"]').click();
    await page.locator('#confirmBudgetActivity').click();
    assert.equal(await page.evaluate(() => fcProjectDocumentPayload().budget_activity_treatment[1].status), 'nocost');
    assert.deepEqual(await page.evaluate(() => fcProjectDocumentPayload().vester.rows), []);
    const complete = await page.evaluate(() => {
      draft.S06.vester_state.relations['P2>P1'] = {score: 3};
      return fcProjectDocumentPayload().vester.rows.map(row => [row.influence, row.dependence]);
    });
    assert.deepEqual(complete, [[0, 3], [3, 0]]);
    await page.evaluate(() => window.fcNavigate('S16'));
    for (const [button, extension, annex] of [
      ['#expDocx', 'docx', false], ['#expPdf', 'pdf', false],
      ['#expReviewDocx', 'docx', true], ['#expReviewPdf', 'pdf', true],
    ]) {
      const response = page.waitForResponse(value => value.url() === origin.origin + '/documents/' + extension &&
        value.request().method() === 'POST', {timeout: 30000});
      const download = page.waitForEvent('download', {timeout: 30000});
      await page.locator(button).click();
      const result = await response;
      assert.equal(result.status(), 200);
      const payload = result.request().postDataJSON();
      assert.equal(payload.budget_activity_treatment[1].status, 'nocost');
      assert.equal(payload.document_kind === 'methodological_annex', annex);
      const file = await download;
      assert.match(file.suggestedFilename(), annex ? /-anexo-revision-metodologica/ : /-proyecto-profesional/);
      const bytes = await fs.readFile(await file.path());
      assert.ok(bytes.length > 1000);
      assert.equal(bytes.subarray(0, extension === 'pdf' ? 5 : 2).toString(), extension === 'pdf' ? '%PDF-' : 'PK');
      console.log('HTTP 200', file.suggestedFilename(), bytes.length);
    }
    console.log('PASS S14 → S16: 12,35 COP, confirmación explícita, edición, sin costo adicional y Vester con cero');
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
