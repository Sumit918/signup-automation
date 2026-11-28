const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  timeout: 180000,
  expect: { timeout: 10000 },
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'https://authorized-partner.vercel.app',
    headless: false,                 
    launchOptions: { slowMo: 300 },  
    video: 'on',                     
    screenshot: 'on',
    trace: 'on',
    viewport: { width: 1280, height: 800 },
  },
});