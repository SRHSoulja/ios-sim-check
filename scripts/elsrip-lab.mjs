// elsrip-lab.mjs (2026-12-07): ELS rip-day proof matrix, layer 3b. The ELS Rip Check page and rip page in the
// emulator's Chrome, connected to the REAL MetaMask app through WalletConnect (the deep link a holder in Chrome, X or
// Telegram gets), against the ELS rip lab's LOCAL fork of Robinhood Chain testnet 46630 served by the VE through a
// temporary tunnel (gmgn-brain work/drafts/exit-liquidity-society/rip-lab, run-phones.sh). Nothing touches a real chain.
//   node elsrip-lab.mjs <chrome cdp base, e.g. http://localhost:9222> <out dir> <label> <lab base url>
// Steps (record in <label>.json, page shots over CDP; MetaMask's own screens are FLAG_SECURE (black), so its texts are
// read with uiautomator by ui-walk.mjs into <label>-mm-*.txt):
//  1 rip-check.html: Connect -> the WalletConnect sheet -> MetaMask -> (app: connect, add/switch 46630) -> back in Chrome.
//  2 the run's fresh MetaMask account gets 1 ETH and 6 testnet packs ON THE FORK (POST <base>/lab/fund).
//  3 Check -> (app: confirm) -> "Passed"; RipCheck.passedAt read back on the fork.
//  4 rip page (index.html): the WalletConnect session restores; "Open sealed packs together" -> "Rip them" ->
//    "Open MetaMask to confirm" -> (app: confirm) -> openedBy read back; then the page's own deliver -> (app: confirm)
//    -> cardOf read back.
// Taps in Chrome are real CDP touches; MetaMask is driven with uiautomator taps (ui-walk.mjs). Env: MM_PW (the run's
// throwaway MetaMask password, shell only), MM_PKG (io.metamask).
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
const [CBASE, OUT, LABEL, BASE0] = process.argv.slice(2);
const BASE = BASE0.replace(/\/$/, ''); const MM = process.env.MM_PKG || 'io.metamask';
mkdirSync(OUT, { recursive: true });
const R = { label: LABEL, base: BASE, steps: [], rows: [], console: [] };
const save = () => writeFileSync(`${OUT}/${LABEL}.json`, JSON.stringify(R, null, 2));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (k, v) => { R.steps.push({ t: new Date().toISOString().slice(11, 19), k, v }); save(); console.log(LABEL, k, JSON.stringify(v ?? null).slice(0, 400)); };
const row = (path, step, ok, extra = {}) => { R.rows.push({ wallet: 'MetaMask app ' + (R.mmVersion || ''), browser: 'Chrome ' + (R.chrome || ''), path, step, result: ok ? 'PASS' : 'FAIL', ...extra }); save(); console.log(LABEL, path, step, ok ? 'PASS' : 'FAIL', extra.error || ''); return ok; };
const adb = (...a) => { try { return execFileSync('adb', a, { maxBuffer: 64e6, timeout: 30000 }).toString(); } catch (e) { return ''; } };
let shotN = 0, mmN = 0;

async function cdp(match) {
  let tg;
  for (let t = 0; t < 20 && !tg; t++) { try { tg = (await (await fetch(CBASE + '/json', { signal: AbortSignal.timeout(5000) })).json()).filter(x => x.type === 'page').find(x => x.url.includes(match)); } catch {} if (!tg) await sleep(2000); }
  if (!tg) return null;
  const ws = new WebSocket(tg.webSocketDebuggerUrl);
  await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; setTimeout(() => bad(new Error('ws open timeout')), 10000); });
  let id = 0; const pending = new Map();
  const send = (method, params = {}, ms = 20000) => new Promise(r => { const i = ++id; const tm = setTimeout(() => { pending.delete(i); r({ timeout: method }); }, ms); pending.set(i, v => { clearTimeout(tm); r(v); }); ws.send(JSON.stringify({ id: i, method, params })); });
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result ?? { error: m.error }); pending.delete(m.id); return; }
    const p = m.params || {};
    if (m.method === 'Runtime.exceptionThrown') R.console.push({ type: 'exception', text: String(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || '').slice(0, 300) });
    if (m.method === 'Runtime.consoleAPICalled' && /error|warn/.test(p.type)) R.console.push({ type: p.type, text: (p.args || []).map(a => a.value ?? a.description ?? a.type).join(' ').slice(0, 300) });
  };
  for (const d of ['Runtime', 'Page']) await send(d + '.enable');
  const ev = async (expr, ms = 15000) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, ms); return r?.result?.value ?? { evalErr: r?.exceptionDetails?.text || r?.error?.message || r?.timeout }; };
  const shot = async name => { const s = await send('Page.captureScreenshot', { format: 'png' }, 60000); const f = `${LABEL}-${String(++shotN).padStart(2, '0')}-${name}.png`; if (s?.data) writeFileSync(`${OUT}/${f}`, Buffer.from(s.data, 'base64')); return f; };
  const touchAt = async (x, y) => { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] }); await sleep(80); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  const tapSel = async sel => { const b = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); if(!e||e.hidden) return null; e.scrollIntoView({block:'center'}); var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width}})()`); if (!b || b.evalErr || !b.w) return false; await sleep(400); await touchAt(b.x, b.y); return true; };
  // the WalletConnect (Reown AppKit) sheet lives in shadow roots: find the smallest visible element whose text is `text`
  const tapDeepText = async re => { const b = await ev(`(function(){var re=new RegExp(${JSON.stringify(re)},'i'),best=null;function walk(n){for(var c of (n.children||[])){var t=(c.innerText||c.textContent||'').trim();var r=c.getBoundingClientRect&&c.getBoundingClientRect();if(r&&r.width>20&&r.height>20&&re.test(t)&&t.length<40){if(!best||r.width*r.height<best.a)best={x:r.left+r.width/2,y:r.top+r.height/2,a:r.width*r.height,t:t,tag:c.tagName}}if(c.shadowRoot)walk(c.shadowRoot);walk(c)}}walk(document);return best})()`); if (!b || b.evalErr) return null; await touchAt(b.x, b.y); return b; };
  const deepTexts = async () => ev(`(function(){var out=[];function walk(n){for(var c of (n.children||[])){if(c.shadowRoot)walk(c.shadowRoot);if(!c.children.length){var t=(c.textContent||'').trim();if(t&&t.length<50)out.push(t)}walk(c)}}walk(document);return [...new Set(out)].slice(0,60)})()`);
  return { send, ev, shot, tapSel, tapDeepText, deepTexts, close: () => ws.close() };
}
const chromeFront = () => { adb('shell', 'am', 'start', '-n', 'com.android.chrome/com.google.android.apps.chrome.Main'); };
const mmFront = () => { adb('shell', 'monkey', '-p', MM, '-c', 'android.intent.category.LAUNCHER', '1'); };
const top = () => (adb('shell', 'dumpsys', 'activity', 'activities').match(/mResumedActivity:? .*? ([\w.]+)\//) || adb('shell', 'dumpsys', 'window').match(/mCurrentFocus=.* ([\w.]+)\//) || [])[1] || '';
// walk MetaMask's request screens: approve words only (never reject), unlock with the run's password
function mmWalk(tag, steps = 8) {
  const pre = `${OUT}/${LABEL}-mm-${String(++mmN).padStart(2, '0')}-${tag}`;
  const WALK = ['^unlock$', '^connect$', '^account 1$', '^confirm$', '^approve$', '^switch network$', '^add network$', '^approve and switch$', '^switch$', '^add$', '^got it$', '^ok$', '^continue$', '^next$', '^open$', '^metamask$', '^not now$', '^close$', '^dismiss$'];
  const r = spawnSync('node', ['scripts/ui-walk.mjs', pre, String(steps), '^(?!x)x$'], { env: { ...process.env, APP: MM, APP_LABEL: 'MetaMask', KEEP_APP: '1', PW: process.env.MM_PW || 'x', WALK: JSON.stringify(WALK) }, timeout: 240000, encoding: 'utf8' });
  const texts = []; for (let i = 1; i <= steps; i++) { const f = `${pre}-${String(i).padStart(2, '0')}.txt`; if (existsSync(f)) texts.push(readFileSync(f, 'utf8').replace(/\s+/g, ' ').slice(0, 300)); }
  log('mm-walk ' + tag, { exit: r.status, texts: texts.slice(-4) });
  return texts;
}
async function rpc(method, params) { const r = await fetch(BASE + '/rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }); return (await r.json()).result; }
const word = n => n.toString(16).padStart(64, '0');
const st = await (await fetch(BASE + '/lab/state')).json(); R.fork = { chainId: st.chainId, forkBlock: st.forkBlock, ripCheck: st.ripCheck, packs: st.packs };
R.mmVersion = (adb('shell', 'dumpsys', 'package', MM).match(/versionName=(\S+)/) || [])[1] || '';
// one connect dance: tap the page's connect, pick MetaMask in the WalletConnect sheet, approve in the app, come back
// what Android started after the sheet tap (the deep link into the wallet app), from logcat; the WalletConnect pairing
// uri carries the session key, so it is cut out before anything is written (the artifacts of this repo are public)
const intents = () => adb('logcat', '-d', '-t', '800').split('\n')
  .filter(l => /START u0|ActivityTaskManager.*(VIEW|io\.metamask)|wc\?uri|metamask:\/\/|metamask\.app\.link|WalletConnect|walletconnect/i.test(l))
  .map(l => l.replace(/(uri=|wc%3A|wc:)[^\s}]*/gi, '$1<redacted>').replace(/symKey[=%][^\s&]*/gi, 'symKey=<redacted>').slice(0, 260)).slice(-12);
async function connectDance(c, sel, connected, tag) {
  adb('logcat', '-c');
  await c.tapSel(sel); await sleep(4000);
  const s1 = await c.shot(tag + '-wc-sheet'); const texts = await c.deepTexts();
  log(tag + ' sheet texts', texts);
  const hit = await c.tapDeepText('^MetaMask$');
  log(tag + ' tapped MetaMask in the sheet', hit);
  await sleep(4000); const it = intents(); log(tag + ' intents after the tap', it);
  // Android can answer the wallet link with its app chooser (run 47758969547: PICK_ACTIVITY ->
  // com.android.settings/.ActivityPicker). The MetaMask walk below presses Back on any other app, which closed the
  // chooser and left MetaMask without the pairing link ("Proposal expired"). Pick MetaMask in the chooser first.
  if (it.some(l => /PICK_ACTIVITY|ResolverActivity|ChooserActivity|ActivityPicker/.test(l)) || /settings|resolver|android$/.test(top())) {
    const pre = `${OUT}/${LABEL}-chooser-${tag}`;
    const r = spawnSync('node', ['scripts/ui-walk.mjs', pre, '3', '^(?!x)x$'], { env: { ...process.env, APP: '', PW: process.env.MM_PW || 'x', WALK: JSON.stringify(['^metamask$', '^just once$', '^always$', '^open$']) }, timeout: 90000, encoding: 'utf8' });
    const t = []; for (let i = 1; i <= 3; i++) { const f = `${pre}-${String(i).padStart(2, '0')}.txt`; if (existsSync(f)) t.push(readFileSync(f, 'utf8').replace(/\s+/g, ' ').slice(0, 300)); }
    log(tag + ' app chooser', { exit: r.status, texts: t }); R.chooser = (R.chooser || []).concat({ tag, texts: t });
    await sleep(3000); log(tag + ' intents after the chooser', intents());
  }
  for (let round = 0; round < 5; round++) {
    await sleep(6000); log(tag + ' top app', top());
    if (!top().includes('metamask')) mmFront();
    await sleep(3000); mmWalk(tag + '-r' + round);
    chromeFront(); await sleep(5000);
    if (await connected()) return { ok: true, sheet: s1, hit };
  }
  return { ok: false, sheet: s1, hit, texts };
}

// ---------- 1-3 Rip Check ----------
let c = await cdp('rip-check');
if (!c) { log('fatal', 'no rip-check page in Chrome'); process.exit(1); }
R.chrome = (await c.ev('navigator.userAgent')).match(/Chrome\/([\d.]+)/)?.[1];
await c.ev("localStorage.setItem('els-age','1')"); await c.send('Page.reload'); await sleep(6000);
const s0 = await c.shot('rc-loaded');
const rcText = async () => { const v = await c.ev("document.getElementById('check-status').textContent+' | '+document.getElementById('check-packs').textContent"); return typeof v === 'string' ? v : 'page not readable over CDP: ' + JSON.stringify(v).slice(0, 160); };
const d1 = await connectDance(c, '#connect', async () => /packs in 0x/i.test(String(await rcText())), 'rc-connect');
const t1 = String(await rcText()); const s1 = await c.shot('rc-connected');
row('ripcheck', 'WalletConnect deep link to MetaMask app, add/switch 46630, connect', d1.ok, { shot: s1, sheet: d1.sheet, page: t1, error: d1.ok ? undefined : t1 + ' (sheet tap ' + JSON.stringify(d1.hit) + ')' });
let account = (t1.match(/0x[0-9a-fA-F]{40}/) || [])[0];
if (account) {
  const f = await (await fetch(BASE + '/lab/fund', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address: account }) })).json();
  log('funded on the fork', f); R.account = account; R.packIds = f.ids;
  await c.ev("dispatchEvent(new Event('focus'))"); await sleep(6000);
  const t2 = String(await rcText()); log('after fund', t2);
  const tapped = await c.tapSel('#run-check'); log('tap Check', tapped); await sleep(4000);
  let passed = false;
  for (let round = 0; round < 4 && !passed; round++) {
    mmFront(); await sleep(4000); mmWalk('rc-check-r' + round); chromeFront(); await sleep(8000);
    passed = /^Passed/.test(String(await c.ev("document.getElementById('check-status').textContent")));
  }
  const t3 = String(await rcText()); const s3 = await c.shot('rc-checked');
  const pa = await rpc('eth_call', [{ to: st.ripCheck, data: '0x799dfc6e' + word(BigInt(account)) }, 'latest']).catch(() => null);   // passedAt(address)
  row('ripcheck', 'Check tx confirmed in the MetaMask app ("Passed" + passedAt on the fork)', passed && pa && BigInt(pa) > 0n, { shot: s3, page: t3, chain: 'passedAt=' + (pa ? BigInt(pa) : '?'), error: passed ? undefined : t3 });
}

// ---------- 4 rip page ----------
await c.send('Page.navigate', { url: BASE + '/' }); await sleep(9000); c.close();
c = await cdp(BASE.replace(/^https?:\/\//, '') + '/');
if (!c) { row('rip', 'rip page open in Chrome', false, { error: 'no rip page target in Chrome (CDP), top app ' + top() }); log('fatal', 'no rip page in Chrome'); process.exit(1); }
const acct = async () => c.ev('(window.__els&&window.__els.V&&window.__els.V.account)||""');
let a = await acct();
if (!a) { const d2 = await connectDance(c, '#primary', async () => !!(await acct()), 'rip-connect'); log('rip page connect', d2.ok); a = await acct(); }
const s4 = await c.shot('rip-connected');
row('rip', 'rip page connected (WalletConnect session reused or reconnected)', !!a && a === String(account).toLowerCase(), { shot: s4, page: String(await c.ev("document.getElementById('status').textContent")), error: a ? undefined : 'no account' });
if (a) {
  await sleep(3000);
  const okBatch = await c.tapSel('#openbatch'); await sleep(4000);
  const okOpen1 = await c.tapSel('#packopen'); await sleep(1500);
  const s5 = await c.shot('rip-confirm-sheet');
  const okOpen2 = await c.tapSel('#packopen'); await sleep(4000);
  log('batch taps', { okBatch, okOpen1, okOpen2 });
  const ids = (R.packIds || []).slice(0, 16), opener = async id => '0x' + String(await rpc('eth_call', [{ to: st.packs, data: '0x985c638d' + word(BigInt(id)) }, 'latest'])).slice(-40);
  let opened = 0, popUsed = false;
  for (let round = 0; round < 4 && opened < 2; round++) {
    const pop = await c.ev("!document.getElementById('walletpop').hidden"); const s = await c.shot('rip-wallet-pop-r' + round);
    if (pop === true) { popUsed = true; await c.tapSel('#walletpop-go'); await sleep(5000); } else { mmFront(); await sleep(4000); }
    mmWalk('rip-open-r' + round); chromeFront(); await sleep(8000);
    opened = 0; for (const id of ids) if ((await opener(id)).toLowerCase() === String(account).toLowerCase()) opened++;
  }
  const s6 = await c.shot('rip-after-open');
  row('rip', 'batch open confirmed in the MetaMask app (openedBy on the fork)' + (popUsed ? ' via "Open MetaMask to confirm"' : ' (app opened by hand)'), opened >= 2, { shot: s6, sheet: s5, chain: opened + ' of ' + ids.length + ' packs opened by ' + account, page: String(await c.ev("document.getElementById('packnote').textContent")) });
  if (opened >= 2) {
    let self = false; for (let i = 0; i < 40 && !self; i++) { await sleep(4000); self = await c.ev("!document.getElementById('packself').hidden") === true; }
    const s7 = await c.shot('rip-deliver-offered');
    row('rip', 'page offers self-delivery after the drand round', self, { shot: s7, page: String(await c.ev("document.getElementById('packnote').textContent")) });
    if (self) {
      await c.tapSel('#packself'); await sleep(4000);
      const cardOf = async id => BigInt(await rpc('eth_call', [{ to: st.packs, data: '0xc22b8d82' + word(BigInt(id)) }, 'latest']) || 0);
      let delivered = false;
      for (let round = 0; round < 4 && !delivered; round++) {
        if (await c.ev("!document.getElementById('walletpop').hidden") === true) { await c.tapSel('#walletpop-go'); await sleep(5000); } else { mmFront(); await sleep(4000); }
        mmWalk('rip-deliver-r' + round); chromeFront(); await sleep(8000);
        for (const id of ids) if (await cardOf(id) > 0n) delivered = true;
      }
      const s8 = await c.shot('rip-delivered');
      row('rip', 'deliver tx confirmed in the MetaMask app (cardOf on the fork)', delivered, { shot: s8, page: String(await c.ev("document.getElementById('packnote').textContent")) });
    }
  }
}
R.done = true; save(); c.close(); process.exit(0);
