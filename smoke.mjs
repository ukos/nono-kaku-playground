import puppeteer from 'puppeteer';

const base = 'http://127.0.0.1:8903/index.html';
const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 420, height: 900 });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await page.goto(base, { waitUntil: 'networkidle0' });
await new Promise(r => setTimeout(r, 300));

const results = [];
const check = (name, cond) => results.push((cond ? 'PASS' : 'FAIL') + ' ' + name);
const active = () => page.evaluate(() => document.querySelector('.screen.active').id);

check('no page errors', errors.length === 0);
check('title screen active', (await active()) === 'screen-title');
check('logo image shown', await page.evaluate(() => {
  const img = document.querySelector('.logo-img');
  return img && img.getAttribute('src') === 'logo.jpg' && img.complete && img.naturalWidth > 0;
}));
check('background matches logo cream', await page.evaluate(() =>
  getComputedStyle(document.body).backgroundColor === 'rgb(247, 240, 221)'));
check('icon links present', await page.evaluate(() =>
  !!document.querySelector('link[rel="apple-touch-icon"]') &&
  [...document.querySelectorAll('link[rel="icon"]')].length >= 2));
check('7 grade buttons', await page.evaluate(() =>
  document.querySelectorAll('#grade-shelf .btn').length === 7));
check('base 4 grades marked 準備中', await page.evaluate(() =>
  [...document.querySelectorAll('#grade-shelf .btn')].slice(0, 4)
    .every(b => b.textContent.includes('準備中'))));
check('2・準1・1級 marked 未解放', await page.evaluate(() =>
  [...document.querySelectorAll('#grade-shelf .btn')].slice(4)
    .every(b => b.textContent.includes('未解放'))));
check('grade order 5級 first / 1級 last', await page.evaluate(() => {
  const bs = [...document.querySelectorAll('#grade-shelf .btn')];
  return bs[0].dataset.grade === 'g5' && bs[6].dataset.grade === 'g1';
}));
check('save initialized', await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('kaku-save-v1'));
  return s && s.wrong && Object.keys(s.wrong).length === 7 &&
    Object.values(s.wrong).every(v => Array.isArray(v)) &&
    s.unlocked && s.unlocked.g2 === false && s.unlocked.gj1 === false && s.unlocked.g1 === false;
}));
check('unlock + KanjiVG notes shown', await page.evaluate(() => {
  const t = document.querySelector('.foot').textContent;
  return t.includes('模擬試験に合格すると') && t.includes('KanjiVG') && t.includes('出題対象外');
}));
check('mode screen exists', await page.evaluate(() => !!document.getElementById('screen-mode')));
check('3 mode buttons', await page.evaluate(() =>
  document.querySelectorAll('#screen-mode [data-mode]').length === 3));

/* 準備中・未解放 grade clicks do not navigate */
await page.evaluate(() => document.querySelector('#grade-shelf .btn').click());
await new Promise(r => setTimeout(r, 150));
check('soon grade click stays on title', (await active()) === 'screen-title');
await page.evaluate(() => document.querySelectorAll('#grade-shelf .btn')[6].click());
await new Promise(r => setTimeout(r, 150));
check('locked grade click stays on title', (await active()) === 'screen-title');

console.log(results.join('\n'));
console.log('total: ' + results.filter(r => r.startsWith('PASS')).length + '/' + results.length + ' passed');
if (errors.length) console.log('errors:', errors.join(' | '));
await browser.close();
