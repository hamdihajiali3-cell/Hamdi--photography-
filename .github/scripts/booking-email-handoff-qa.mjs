import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {extname, resolve, sep} from 'node:path';
import {chromium} from 'playwright';
const origin='https://hamdiphoto.com.tr';
const root=process.cwd();
const browser=await chromium.launch();
try {
for (const lang of ['ar','tr']) {
  const context=await browser.newContext({locale:lang==='ar'?'ar-SY':'tr-TR'});
  const page=await context.newPage(); page.setDefaultTimeout(10000);
  const calls=[];
  await page.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.origin!==origin)return route.abort();
    if(u.pathname.startsWith('/api/')){
      calls.push([u.pathname,route.request().method()]);
      if(u.pathname==='/api/order/status')return route.fulfill({json:{enabled:true,voice:true,channels:{email:true}}});
      return route.fulfill({status:404});
    }
    const name=u.pathname.endsWith('/')?u.pathname+'index.html':u.pathname==='/hamdi-ai/booking'?u.pathname+'.html':u.pathname;
    const path=resolve(root,'.'+name);
    assert(path.startsWith(root+sep));
    const body=await readFile(path).catch(()=>null);
    const mime={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css'};
    return body?route.fulfill({body,contentType:mime[extname(path)]}):route.fulfill({status:404});
  });
  await page.goto(origin+(lang==='ar'?'/':'/tr/'),{waitUntil:'domcontentloaded'});
  assert.equal(await page.locator('html').getAttribute('lang'),lang);
  const launcher=page.locator('[data-service="portrait"]').first();
  await launcher.click();
  const frame=page.frameLocator('#direct-booking-frame');
  await frame.locator('#order-form [name=name]').fill('QA Draft');
  await frame.locator('#order-next').click();
  await frame.locator('#order-form [name=channel]').selectOption('email');
  await frame.locator('#order-next').click();
  await frame.locator('#order-form [name=contact]').fill('qa@example.com');
  await frame.locator('#order-next').click();
  await frame.locator('#order-skip').click();
  await frame.locator('#order-form [name=notes]').fill('QA only & no delivery');
  await frame.locator('#order-send').click();
  const link=page.locator('#direct-booking-contact');
  await link.waitFor();
  const target=new URL(await link.getAttribute('href'));
  assert.equal(target.protocol,'mailto:');
  assert.equal(target.pathname,'hamdihajiali76@gmail.com');
  assert.equal(target.searchParams.get('subject'),lang==='tr'?'Fotoğraf çekimi talebi':'طلب حجز تصوير');
  assert.match(target.searchParams.get('body'),/QA Draft/);
  assert.match(target.searchParams.get('body'),/qa@example\.com/);
  assert.match(target.searchParams.get('body'),/QA only & no delivery/);
  assert.match(await frame.locator('#order-status').textContent(),lang==='tr'?/Taslak hazır/:/المسودة جاهزة/);
  assert(!calls.some(([p,m])=>p==='/api/order/send'||m==='POST'));
  await page.locator('#direct-booking-close').click();
  assert.equal(await link.getAttribute('href'),'mailto:hamdihajiali76@gmail.com');
  assert.equal(await link.isVisible(),false);
  console.log(lang+': draft link includes expected destination, localized subject and fake fields; no POST');
  await context.close();
}
}finally{await browser.close()}
