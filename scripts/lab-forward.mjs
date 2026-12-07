// lab-forward.mjs (2026-12-07): http://127.0.0.1:<port> -> <https origin>, a plain pass-through. The ELS rip lab is
// served from the VE through a temporary trycloudflare.com tunnel, but WalletConnect's relay only accepts origins on the
// project's allowlist, and "Using localhost (or 127.0.0.1) is always permitted" (docs.reown.com/cloud/relay, read
// 2026-12-07). So the phone opens the lab at http://localhost:<port>: on Android through `adb reverse`, on the iOS
// Simulator directly (it shares the Mac's network). Run 47748871594 (tunnel origin): "WalletConnect is not available".
//   node lab-forward.mjs <port> <https origin>
import http from 'node:http';
import https from 'node:https';
const [PORT, TARGET] = process.argv.slice(2);
const t = new URL(TARGET);
if (t.protocol !== 'https:' || !/^\d+$/.test(PORT || '')) { console.error('usage: lab-forward.mjs <port> <https origin>'); process.exit(64); }
http.createServer((req, res) => {
  const up = https.request({ host: t.hostname, port: 443, method: req.method, path: req.url, headers: { ...req.headers, host: t.host } }, r => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  up.on('error', e => { if (!res.headersSent) res.writeHead(502); res.end('lab-forward: ' + e.message); });
  req.pipe(up);
}).listen(+PORT, '127.0.0.1', () => console.log('lab-forward http://127.0.0.1:' + PORT, '->', t.origin));
