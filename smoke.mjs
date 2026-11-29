/* KAKU smoke test (headless Chrome via puppeteer-core). Run AFTER building.
   Serves the app dir over http (data file requires it). */
import puppeteer from 'puppeteer-core';

const URL = 'http://localhost:8903/';
let pass = 0, fail = 0;
const check = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };

const browser = await puppeteer.launch({
  executablePath: process.env.HOME + '/.cache/puppeteer/chrome/linux-157.0.8103.78/chrome-linux64/chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage']
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.goto(URL, { waitUntil: 'networkidle0' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0' });

const active = () => page.evaluate(() => document.querySelector('.screen.active').id);

check('no page errors', errors.length === 0);
check('title screen active', (await active()) === 'screen-title');
check('logo image shown', await page.evaluate(() =>
  !!document.querySelector('.logo-frame img')));
check('background matches logo cream', await page.evaluate(() =>
  getComputedStyle(document.body).backgroundColor === 'rgb(247, 240, 221)'));
check('icon links present', await page.evaluate(() =>
  !!document.querySelector('link[rel="apple-touch-icon"]') &&
  !!document.querySelector('link[rel="icon"]')));
check('10 grade buttons', await page.evaluate(() =>
  document.querySelectorAll('#grade-shelf .btn').length === 10));
check('8級・7級・6級 and 5級・4級・3級・準2級 are open (no tag)', await page.evaluate(() => {
  const bs = [...document.querySelectorAll('#grade-shelf .btn')];
  return [0, 1, 2, 3, 4, 5, 6].every(i =>
    !bs[i].textContent.includes('準備中') && !bs[i].textContent.includes('未解放'));
}));
check('2・準1・1級 marked 未解放', await page.evaluate(() =>
  [...document.querySelectorAll('#grade-shelf .btn')].slice(7)
    .every(b => b.textContent.includes('未解放'))));
check('save initialized with unlock state', await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('kaku-save-v1'));
  return s && s.wrong && Object.keys(s.wrong).length === 10 &&
    s.unlocked && s.unlocked.g2 === false && s.unlocked.gj1 === false && s.unlocked.g1 === false;
}));
check('data files loaded (per-grade question/kanji counts)', await page.evaluate(() => {
  const spec = { g8: [112, 28], g7: [112, 28], g6: [112, 28], g5: [112, 28], g4: [112, 28],
    g3: [112, 28], gj2: [112, 28], g2: [112, 28], gj1: [112, 28], g1: [112, 28] };
  return Object.entries(spec).every(([id, [nq, nk]]) =>
    window.__kaku.data[id].questions.length === nq &&
    Object.keys(window.__kaku.data[id].kanji).length === nk);
}));

/* open 1級 -> mode screen (flow test runs on the newest grade;
   note: 1級 is locked in a fresh save, so unlock it directly for the flow test) */
await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('kaku-save-v1'));
  s.unlocked.g1 = true;
  localStorage.setItem('kaku-save-v1', JSON.stringify(s));
});
await page.reload({ waitUntil: 'networkidle0' });
await page.evaluate(() => document.querySelectorAll('#grade-shelf .btn')[9].click());
await new Promise(r => setTimeout(r, 150));
check('mode screen after grade click', (await active()) === 'screen-mode');
check('review is soon with 0 wrong', await page.evaluate(() =>
  document.querySelector('[data-mode="review"]').classList.contains('soon')));

/* helper: answer current choice question correctly */
async function answerChoiceCorrectly(){
  await page.evaluate(() => {
    const S = window.__kaku.session;
    const q = S.list[S.idx];
    document.querySelectorAll('#screen-quiz .choices .btn')[q.ans].click();
  });
  await new Promise(r => setTimeout(r, 60));
}
/* helper: draw the current writing question's kanji from reference strokes */
async function drawCurrentKanji(){
  await page.evaluate(() => {
    const S = window.__kaku.session;
    const q = S.list[S.idx];
    const ref = window.__kaku.data[window.__kaku.grade.id].kanji[q.target];
    const pad = document.getElementById('pad');
    const rect = pad.getBoundingClientRect();
    const toClient = (v, isX) => isX
      ? rect.left + (v / 109) * rect.width
      : rect.top + (v / 109) * rect.height;
    const fire = (type, x, y) => pad.dispatchEvent(new PointerEvent(type, {
      clientX: x, clientY: y, pointerId: 1, bubbles: true, cancelable: true }));
    ref.strokes.forEach(rs => {
      fire('pointerdown', toClient(rs.s[0], true), toClient(rs.s[1], false));
      fire('pointermove', toClient(rs.m[0], true), toClient(rs.m[1], false));
      fire('pointermove', toClient(rs.e[0], true), toClient(rs.e[1], false));
      fire('pointerup', toClient(rs.e[0], true), toClient(rs.e[1], false));
    });
  });
  await new Promise(r => setTimeout(r, 60));
}

/* practice: first question is a choice question */
await page.evaluate(() => document.querySelector('[data-mode="practice"]').click());
await new Promise(r => setTimeout(r, 150));
check('practice starts on quiz screen', (await active()) === 'screen-quiz');
await answerChoiceCorrectly();
check('correct feedback shown', await page.evaluate(() =>
  document.querySelector('#screen-quiz .feedback').textContent.includes('正解です')));
check('no wrong recorded for correct answer', await page.evaluate(() =>
  window.__kaku.save.wrong.g1.length === 0));

/* advance until a writing question appears (pool pattern: 4 choice + 1 write) */
for (let i = 0; i < 4; i++){
  await page.evaluate(() => document.getElementById('quiz-next').click());
  await new Promise(r => setTimeout(r, 80));
  if ((await active()) === 'screen-write') break;
  await answerChoiceCorrectly();
}
check('writing screen reached', (await active()) === 'screen-write');
await drawCurrentKanji();
await page.evaluate(() => document.getElementById('write-judge').click());
await new Promise(r => setTimeout(r, 120));
check('handwriting judged correct', await page.evaluate(() =>
  document.getElementById('write-feedback').textContent.includes('正解です')));
check('overlay comparison shown', await page.evaluate(() =>
  document.getElementById('overlay-box').classList.contains('show') &&
  !!document.querySelector('#overlay-box svg')));

/* quit to mode, then run a full mock answering everything correctly */
await page.evaluate(() => document.querySelector('#screen-write [data-quit]').click());
await new Promise(r => setTimeout(r, 100));
await page.evaluate(() => document.querySelector('[data-mode="mock"]').click());
await new Promise(r => setTimeout(r, 150));
let guard = 0;
while ((await active()) !== 'screen-result' && guard++ < 40){
  const scr = await active();
  if (scr === 'screen-quiz'){
    await page.evaluate(() => {
      const S = window.__kaku.session;
      const q = S.list[S.idx];
      document.querySelectorAll('#screen-quiz .choices .btn')[q.ans].click();
    });
    await new Promise(r => setTimeout(r, 50));
    await page.evaluate(() => document.getElementById('quiz-next').click());
  } else if (scr === 'screen-write'){
    await drawCurrentKanji();
    await page.evaluate(() => document.getElementById('write-judge').click());
  }
  await new Promise(r => setTimeout(r, 80));
}
check('mock finishes on result screen', (await active()) === 'screen-result');
check('mock score is full marks', await page.evaluate(() =>
  document.getElementById('result-score').textContent.trim() === '30 / 30'));
check('mock result shows the grade pass line (1級 = 80%)', await page.evaluate(() =>
  document.getElementById('result-sub').textContent.includes('合格ライン 80%')));
check('mock shows 合格 badge', await page.evaluate(() =>
  document.getElementById('result-badge').textContent.includes('合格')));
check('passing 1級 mock shows no further unlock (final grade)', await page.evaluate(() =>
  !document.getElementById('unlock-note').textContent.includes('解放')));
await page.evaluate(() => document.getElementById('result-to-title').click());
await new Promise(r => setTimeout(r, 100));
check('1級 is fully open on the shelf (no 未解放・準備中 tag)', await page.evaluate(() => {
  const b = document.querySelectorAll('#grade-shelf .btn')[9];
  return !b.textContent.includes('準備中') && !b.textContent.includes('未解放');
}));

/* handwriting tolerance (loosened 2026-11-29): one reversed long stroke is
   forgiven, two are not. Reversing keeps the point set (and bbox) identical,
   so other strokes normalize exactly as the reference. */
check('handwriting: one off stroke is forgiven', await page.evaluate(() => {
  const ref = window.__kaku.data.g1.kanji['亀'];
  const longIdx = ref.strokes
    .map((rs, i) => ({ i, len: Math.hypot(rs.e[0] - rs.s[0], rs.e[1] - rs.s[1]) }))
    .filter(x => x.len > 35).map(x => x.i);
  const mk = rev => ref.strokes.map((rs, i) => {
    const pts = [rs.s, rs.m, rs.e];
    return rev.includes(i) ? [...pts].reverse() : pts;
  });
  const one = window.__kaku.judge({ target: '亀' }, mk([longIdx[0]]));
  const two = window.__kaku.judge({ target: '亀' }, mk([longIdx[0], longIdx[1]]));
  return one.ok === true && two.ok === false;
}));

await browser.close();
console.log(`total: ${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
