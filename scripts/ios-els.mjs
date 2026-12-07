// ios-els.mjs (2026-12-07): ELS rip-day proof matrix, layer 3c, iPhone part. Mobile Safari on the iOS Simulator has
// no wallet apps (the App Store is not on the simulator), so this proves only what Safari itself does: the Rip Check
// page and the rip page load from the ELS rip lab (the VE's local testnet fork, through a temporary tunnel), show no
// injected wallet, and Connect opens the WalletConnect sheet with MetaMask in it. Taps are SYNTHETIC (a click
// dispatched in the page through WebKit's inspector; there is no Input domain on iOS), so this tests the page's logic
// in WebKit, not iOS touch handling or the jump into a wallet app.
//   node ios-els.mjs <out dir> <label> <udid> <page url>
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const [OUT, LABEL, UDID, URL0] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const R = { label: LABEL, url: URL0, steps: [], console: [], shots: [], synthetic: true };
const save = () => writeFileSync(`${OUT}/${LABEL}.json`, JSON.stringify(R, null, 2));
const log = (k, v) => { R.steps.push({ k, v }); save(); console.log(LABEL, k, JSON.stringify(v ?? null).slice(0, 400)); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const host = new URL(URL0).host;
let pages = [], pg = null, ws = null, id = 0, target = null; const pending = new Map();
const list = async () => { try { pages = await (await fetch('http://localhost:9222/json', { signal: AbortSignal.timeout(4000) })).json(); } catch (e) { R.listErr = String(e); pages = []; } return pages; };
const attach = async () => {
  for (let t = 0; t < 30; t++) { await list(); pg = pages.filter(p => (p.url || '').includes(host)).pop(); if (pg) break; await sleep(2000); }
  R.pages = pages.map(p => p.url); if (!pg) { R.fatal = 'no lab page from iwdp'; save(); process.exit(1); }
  target = null; ws = new WebSocket(pg.webSocketDebuggerUrl);
  await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; setTimeout(() => bad(new Error('ws timeout')), 10000); });
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Target.targetCreated' && m.params.targetInfo.type === 'page') { target = m.params.targetInfo.targetId; return; }
    if (m.method === 'Target.dispatchMessageFromTarget') { const x = JSON.parse(m.params.message); if (x.id && pending.has(x.id)) { pending.get(x.id)(x); pending.delete(x.id); } else if (x.method === 'Console.messageAdded') { const c = x.params.message; if (/error|warning/.test(c.level)) R.console.push({ level: c.level, text: String(c.text).slice(0, 300) }); } return; }
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  await sleep(1500);
};
const send = (method, params = {}, ms = 15000) => new Promise(r => {
  const i = ++id, t = setTimeout(() => { pending.delete(i); r({ timeout: method }); }, ms); pending.set(i, v => { clearTimeout(t); r(v); });
  const inner = { id: i, method, params };
  ws.send(JSON.stringify(target ? { id: ++id + 100000, method: 'Target.sendMessageToTarget', params: { targetId: target, message: JSON.stringify(inner) } } : inner));
});
const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true }); if (r.timeout) return { evalErr: 'timeout' }; const x = r.result || {}; if (x.wasThrown) return { evalErr: x.result && x.result.description }; return x.result ? x.result.value : null; };
let n = 0;
const shot = name => { const f = `${OUT}/${LABEL}-${String(++n).padStart(2, '0')}-${name}.png`; try { execFileSync('xcrun', ['simctl', 'io', UDID, 'screenshot', f], { timeout: 30000 }); R.shots.push(f); } catch (e) { R.shots.push(f + ' FAILED'); } save(); return f; };
const DEEP = `(()=>{const out=[];const walk=n=>{for(const c of (n.children||[])){if(c.shadowRoot)walk(c.shadowRoot);if(!c.children.length){const t=(c.textContent||'').trim();if(t&&t.length<50)out.push(t)}walk(c)}};walk(document);return [...new Set(out)].slice(0,60)})()`;
await attach(); await send('Console.enable'); await send('Runtime.enable');
await ev("localStorage.setItem('els-age','1'); location.reload(); 1"); try { ws.close(); } catch {}
await sleep(9000); await attach(); await send('Console.enable'); await send('Runtime.enable');
const rc = /rip-check/.test(URL0);
log('href', await ev('location.href'));
log('injected wallet', await ev('typeof window.ethereum'));
log('page text', await ev(rc ? "document.getElementById('check-status').textContent" : "document.getElementById('status').textContent+' | '+document.getElementById('primary').textContent"));
shot('loaded');
log('tap connect (synthetic click)', await ev(`(()=>{const b=document.getElementById(${JSON.stringify(rc ? 'connect' : 'primary')});if(!b)return 'no button';b.click();return b.textContent})()`));
let texts = [];
for (let i = 0; i < 10; i++) { await sleep(2000); texts = await ev(DEEP); if (Array.isArray(texts) && texts.some(t => /metamask|walletconnect|all wallets|scan/i.test(t))) break; }
R.sheetTexts = texts; R.wcSheet = Array.isArray(texts) && texts.some(t => /metamask/i.test(t));
log('WalletConnect sheet', { shown: R.wcSheet, texts: Array.isArray(texts) ? texts.slice(0, 30) : texts });
shot('after-connect');
log('page text after', await ev(rc ? "document.getElementById('check-status').textContent" : "document.getElementById('status').textContent"));
save(); try { ws.close(); } catch {} process.exit(0);
