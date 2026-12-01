import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
fs.mkdirSync('qa-screenshots',{recursive:true});
const browser = await chromium.launch({headless:true,args:['--no-sandbox']});
try {
  for (const [label, viewport] of [['phone',{width:375,height:812}], ['desktop',{width:1280,height:900}]]) {
    const page = await browser.newPage({viewport,reducedMotion:'no-preference'});
    try {
      await page.goto('http://127.0.0.1:8090/hamdi-ai/assistant.html?embed=1&lang=ar&parentOrigin=http%3A%2F%2F127.0.0.1%3A8090', {waitUntil:'domcontentloaded'});
      const state = await page.evaluate(() => {
        document.documentElement.dataset.floatingNur='true';
        document.documentElement.dataset.consultation='true';
        const proj = document.querySelector('.tau-projection');
        const art = document.querySelector('.tau-projection-art');
        const dlg = document.querySelector('#voice-dialog');
        const beam = getComputedStyle(proj,'::before').backgroundImage;
        const circleAfter = getComputedStyle(proj,'::after').content;
        const other = getComputedStyle(document.querySelector('.orb-scene'),'::before').content;
        const figureAnimation = getComputedStyle(art).animationName;
        const lightArcs = [...document.querySelectorAll('.nur-orbit-light')];
        const glowPoints = [...document.querySelectorAll('.nur-orbit-spark')];
        const arcDisplays = lightArcs.map(el => getComputedStyle(el).display);
        const sparkDisplays = glowPoints.map(el => getComputedStyle(el).display);
        const lightHitTest = lightArcs.every(el => getComputedStyle(el).pointerEvents === 'none')
          && glowPoints.every(el => getComputedStyle(el).pointerEvents === 'none');
        if (!dlg.open) dlg.showModal();
        const glass = getComputedStyle(dlg).backgroundColor;
        const scrim = getComputedStyle(dlg,'::backdrop').backgroundColor;
        return {beam,circleAfter,other,figureAnimation,glass,scrim, artPath: art.getAttribute('src'),
          arcCount:lightArcs.length,sparkCount:glowPoints.length,arcDisplays,sparkDisplays,lightHitTest};
      });
      assert.match(state.beam,/radial-gradient/,'Projection light must be present above the figure');
      assert.equal(state.circleAfter,'none','No projection ring over the figure');
      assert.equal(state.other,'none','Orb pseudo-circle must be absent');
      assert.equal(state.figureAnimation,'none','The figure stays still at rest');
      assert.match(state.artPath,/nur-scanline-hologram\.png$/,'Use the approved portrait');
      assert(state.arcDisplays.every(display => display === 'none'),'Orbit arcs remain hidden');
      assert(state.sparkDisplays.every(display => display === 'none'),'Orbit sparks remain hidden');
      assert(state.lightHitTest,'Decorative rings and lights must not capture voice taps');
      assert(state.glass.includes('rgba('),'Consent must be translucent, not white');
      assert.equal(state.scrim,'rgba(0, 0, 0, 0)','Consent backdrop should be transparent');
      await page.screenshot({path:'qa-screenshots/nur-glass-'+label+'.png',animations:'disabled'});
      await page.locator('#voice-dialog .dialog-close').click();
      await page.screenshot({path:'qa-screenshots/nur-no-ring-'+label+'.png',animations:'disabled'});
      console.log('PASS Nur transparent glass and steady gold projection',label,JSON.stringify(state));
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
