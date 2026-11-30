const {defineConfig}=require('@playwright/test');
module.exports=defineConfig({testDir:'./e2e',testMatch:'**/s06-candidate.spec.cjs',workers:1,retries:0,timeout:45000,use:{browserName:'chromium',trace:'retain-on-failure'}});
