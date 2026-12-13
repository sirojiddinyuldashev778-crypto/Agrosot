// Brauzer sinovi: npm run dev ishlab turganda. Haqiqiy foydalanuvchi oqimi.
const { chromium } = require(process.env.PW || 'playwright');
const assert = require('node:assert/strict');
const URL = process.env.URL || 'http://localhost:8788';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  const shot = n => p.screenshot({ path: `/tmp/t/${n}.png`, fullPage: true });
  await p.goto(URL);
  await p.fill('#aN', 'Sirojiddin'); await p.fill('#aP', '90 123 45 67'); await p.fill('#aW', 'parol123'); await p.fill('#aW2', 'parol123');
  await p.click('#aB'); await p.waitForSelector('[data-a=tpl]'); await shot('e1');
  await p.click('[data-a=tpl]'); await p.waitForSelector('[data-sprice]');
  const prices = [14000, 11000, 8000, 5000, 3000, 9000, 7000, 5000, 3500, 2000];
  const ins = await p.$$('[data-sprice]');
  for (let i = 0; i < ins.length; i++) { await ins[i].fill(String(prices[i])); await ins[i].press('Enter'); await p.waitForTimeout(150); }
  await p.waitForTimeout(500); await shot('e2');
  await p.click('nav a[data-v=sotuv]'); await p.waitForSelector('.lrow');
  const type = async s => { for (const ch of s) await p.click(`[data-key="${ch}"]`); };
  const line = async (i, kg, price) => { await p.click(`.lrow >> nth=${i}`); await type(kg); if (price) { await p.click('#fPr'); await type(price); } await p.click('#shSave'); };
  await line(0, '120'); await line(1, '60,5', '10000'); await line(5, '40');
  assert.equal(await p.textContent('#cartV'), "2 645 000 so'm");
  assert.equal((await p.$$('.ln')).length, 3);
  await shot('e3');
  await p.click('#sellB'); await p.waitForFunction(() => /Saqlandi/.test(document.getElementById('toastT').textContent));
  // internetsiz sotuv
  await ctx.setOffline(true);
  await line(6, '10'); await p.click('#sellB');
  await p.waitForFunction(() => /Internet yo'q/.test(document.getElementById('toastT').textContent));
  assert.match(await p.textContent('#pill'), /1/);
  await p.reload().catch(() => {}); await p.waitForTimeout(800);   // offline qayta ochish (service worker)
  await shot('e4');
  await ctx.setOffline(false); await p.evaluate(() => dispatchEvent(new Event('online')));
  await p.waitForFunction(() => document.getElementById('pill').dataset.state === 'ok', null, { timeout: 20000 });
  await p.click('nav a[data-v=tarix]'); await p.waitForSelector('.sale');
  assert.equal((await p.$$('.sale')).length, 2);
  assert.match(await p.textContent('#hist .total .v'), /2 715 000/);
  await shot('e5');
  await p.click('nav a[data-v=hisobot]'); await p.waitForSelector('#rep .total');
  assert.match(await p.textContent('#rep .money .pf b'), /2 715 000/);
  await shot('e6');
  // kirim-chiqim
  await p.click('nav a[data-v=xarajat]'); await p.waitForSelector('#kF');
  await p.click('#kS'); assert.match(await p.textContent('#kE'), /Turini/);
  await p.click(`[data-a=kcat][data-id="O'g'it"]`); await p.fill('#kA', '250000'); await p.fill('#kN', '2 qop karbamid'); await p.click('#kS');
  await p.waitForFunction(() => /Saqlandi/.test(document.getElementById('toastT').textContent));
  await p.waitForSelector('#kList .cash');
  await ctx.setOffline(true);
  await p.click('[data-a=kcat][data-id="Ish haqi"]'); await p.fill('#kA', '100000'); await p.click('#kS');
  await p.waitForFunction(() => /Internet yo'q/.test(document.getElementById('toastT').textContent));
  await p.waitForFunction(() => document.querySelectorAll('#kList .cash').length === 2);
  await shot('e6b');
  await ctx.setOffline(false); await p.evaluate(() => dispatchEvent(new Event('online')));
  await p.waitForFunction(() => document.getElementById('pill').dataset.state === 'ok', null, { timeout: 20000 });
  await p.click('nav a[data-v=tarix]'); await p.waitForFunction(() => document.querySelectorAll('#hist .cash').length === 2);
  await p.click('nav a[data-v=hisobot]'); await p.waitForSelector('#rep .money');
  assert.match(await p.textContent('#rep .money .pf b'), /2 365 000/);
  await shot('e6c');
  // sotuvchi
  await p.click('nav a[data-v=sozlama]'); await p.click('details:has(#uF) summary'); await p.fill('#uN', 'Ali'); await p.fill('#uP', '91 111 22 33'); await p.fill('#uW', 'sotuv12');
  await p.click('#uF button'); await p.waitForSelector('[data-a=uoff]'); await shot('e7');
  await p.click('[data-a=logout]'); await p.waitForSelector('#authF');
  await p.fill('#aP', '911112233'); await p.fill('#aW', 'xato12'); await p.click('#aB');
  await p.waitForFunction(() => /noto'g'ri/.test(document.getElementById('aE').textContent));
  await p.fill('#aW', 'sotuv12'); await p.click('#aB'); await p.waitForSelector('.lrow');
  assert.equal((await p.$$('nav a')).length, 4, 'sotuvchida Sotuv, Xarajat, Tarix, Sozlamalar');
  await p.goto(URL + '/#hisobot'); await p.waitForTimeout(500); assert.equal(await p.textContent('#ttl'), 'Sotuv');
  await shot('e8');
  console.log('errors:', errs); assert.deepEqual(errs, []);
  await b.close(); console.log('E2E OK');
})().catch(e => { console.error(e); process.exit(1); });
