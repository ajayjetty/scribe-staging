/** Page shell and small HTML helpers. Pages are plain server-rendered HTML: no client build. */
import type { User } from "../notes";

export const esc = (v: unknown): string =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
/** A value already made safe. */
export type Html = string;

export const SAFETY_LINE =
  "The clinician reviews and signs every note. Scribe gives no medical advice, makes no diagnosis and is not a medical device.";

export type PageOpts = {
  title: string;
  user?: User;
  csrf?: string;
  flash?: string;
  error?: string;
  modelName?: string;
  modelLeaves?: boolean;
  transcriberName?: string;
  transcriberLeaves?: boolean;
  demo?: boolean;
  orgName?: string;
};

/** Ties each visible label to the field right after it, so clicking the label moves there and a screen reader says it. */
export function bindLabels(html: Html): Html {
  let n = 0;
  return html.replace(
    /<label(?![^>]*\bfor=)([^>]*)>([^<]*)<\/label>(\s*)<(input|select|textarea)\b([^>]*)/g,
    (_m, attrs, text, gap, tag, rest) => {
      const has = (rest as string).match(/\bid="([^"]+)"/)?.[1];
      const fieldId = has ?? `field-${++n}`;
      return `<label for="${fieldId}"${attrs}>${text}</label>${gap}<${tag}${has ? "" : ` id="${fieldId}"`}${rest}`;
    },
  );
}

export function page(o: PageOpts, body: Html): Html {
  const nav = o.user
    ? `<nav>
      <a href="/">Visits</a><a href="/patients">Patients</a><a href="/recipients">Recipients</a>${o.user.role === "admin" ? "" : `<a href="/meetings">Meetings</a><a href="/tasks">Tasks</a>`}
      ${o.user.role === "admin" ? `<a href="/templates">Templates</a><a href="/formats">Formats</a><a href="/team">People</a><a href="/model-use">Model use</a><a href="/settings">Settings</a><a href="/audit">Audit trail</a>` : ""}
      <span class="who"><a href="/account">${esc(o.user.name)}</a> · ${esc(o.user.role)}${o.orgName ? ` · ${esc(o.orgName)}` : ""}</span>
      <form method="post" action="/logout" class="inline"><input type="hidden" name="_csrf" value="${esc(o.csrf)}"><button class="link">Sign out</button></form>
    </nav>`
    : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(o.title)} · Scribe</title><link rel="stylesheet" href="/app.css"><link rel="manifest" href="/manifest.webmanifest"><meta name="theme-color" content="#0b5d6b"><link rel="icon" href="/icon.svg" type="image/svg+xml"><script src="/pwa.js" defer></script></head><body>
<header><a class="brand" href="/">Scribe</a>${nav}</header>
<div class="safety">${esc(SAFETY_LINE)}${o.demo ? " Demo data is made up." : ""}</div>
${o.modelName ? `<div class="model ${o.modelLeaves || o.transcriberLeaves ? "leaves" : ""}">Drafting with: <b>${esc(o.modelName)}</b>. ${o.modelLeaves ? "Transcripts are sent to this model service, outside this server." : "Transcripts stay on this server."}${o.transcriberName ? ` Transcribing recordings with: <b>${esc(o.transcriberName)}</b>. ${o.transcriberLeaves ? "Recordings are sent to this transcription service, outside this server." : "Recordings stay on this server."}` : ""}${!o.modelLeaves && !o.transcriberLeaves ? " Nothing leaves this server." : ""}</div>` : ""}
<main>
${o.flash ? `<div class="flash">${esc(o.flash)}</div>` : ""}${o.error ? `<div class="flash bad">${esc(o.error)}</div>` : ""}
${body}
</main></body></html>`;
}

export const csrfField = (csrf: string | undefined): Html => `<input type="hidden" name="_csrf" value="${esc(csrf)}">`;
export const words = (v: unknown): string => String(v ?? "").replace(/_/g, " ");
export const option = (value: string, label: string, selected = false): Html =>
  `<option value="${esc(value)}"${selected ? " selected" : ""}>${esc(label)}</option>`;

export const CSS = `
:root{--ink:#16202a;--soft:#5b6875;--line:#d9dee4;--bg:#f6f7f9;--card:#fff;--brand:#0b5d6b;--ok:#17663a;--okbg:#e7f4ec;--warn:#8a4b00;--warnbg:#fff3df;--bad:#9b1c1c;--badbg:#fdeaea;--mark:#ffe58a}
*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;color:var(--ink);background:var(--bg)}
header{display:flex;align-items:center;gap:20px;padding:10px 20px;background:var(--brand);color:#fff;flex-wrap:wrap}
header a{color:#fff;text-decoration:none}.brand{font-weight:700;font-size:18px}nav{display:flex;gap:16px;align-items:center;flex:1;flex-wrap:wrap}
.who{margin-left:auto;opacity:.85;font-size:13px}.safety{background:#eef3f5;border-bottom:1px solid var(--line);padding:6px 20px;font-size:13px;color:var(--soft)}
.model{padding:6px 20px;font-size:13px;background:var(--okbg);color:var(--ok);border-bottom:1px solid var(--line)}.model.leaves{background:var(--warnbg);color:var(--warn)}
main{max-width:1200px;margin:0 auto;padding:20px 16px}h1{font-size:22px;margin:0 0 12px}h2{font-size:17px;margin:20px 0 8px}h3{font-size:14px;margin:14px 0 6px;text-transform:uppercase;letter-spacing:.04em;color:var(--soft)}
.card{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:16px;margin-bottom:16px}
table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}th{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--soft)}
a{color:var(--brand)}input,select,textarea{font:inherit;padding:7px 9px;border:1px solid #b8c0c9;border-radius:6px;background:#fff;max-width:100%}textarea{width:100%}
:focus-visible{outline:3px solid var(--brand);outline-offset:2px}label{display:block;font-size:13px;color:var(--soft);margin:8px 0 2px}button,.btn{font:inherit;padding:7px 14px;border-radius:6px;border:1px solid var(--brand);background:var(--brand);color:#fff;cursor:pointer;text-decoration:none;display:inline-block}
button.quiet,.btn.quiet{background:#fff;color:var(--brand)}button.link{background:none;border:none;color:inherit;text-decoration:underline;padding:0;cursor:pointer}button.small{padding:2px 8px;font-size:12px}
form.inline{display:inline}.flash{background:var(--okbg);color:var(--ok);padding:10px 14px;border-radius:6px;margin-bottom:14px}.flash.bad{background:var(--badbg);color:var(--bad)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px}.two{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:16px}@media(max-width:900px){.two{grid-template-columns:1fr}}
.tag{display:inline-block;font-size:11px;padding:1px 7px;border-radius:10px;border:1px solid var(--line);color:var(--soft);white-space:nowrap}
.tag.transcript,.tag.record,.tag.note,.tag.ok,.tag.signed,.tag.approved,.tag.accepted{background:var(--okbg);color:var(--ok);border-color:#b9dcc6}
.tag.clinician,.tag.draft,.tag.suggested{background:#eaf1fb;color:#1d4f91;border-color:#c5d6ef}
.tag.untraced,.tag.missing,.tag.out_of_date,.tag.rejected{background:var(--badbg);color:var(--bad);border-color:#f0bcbc}.tag.replaced{background:#eee}
.sticky{position:sticky;top:10px}.transcript{white-space:pre-wrap;font-size:14px;max-height:72vh;overflow:auto}.transcript mark{background:var(--mark);padding:1px 0}
.item{padding:8px 0;border-bottom:1px solid var(--line)}.item:last-child{border-bottom:none}.item.untraced{background:var(--badbg);margin:0 -8px;padding:8px}
.item .src{font-size:12px;color:var(--soft);margin-top:2px}.item .src q{font-style:italic}.item form{margin-top:4px}
.item textarea{min-height:44px}.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.muted{color:var(--soft);font-size:13px}
.preview{white-space:pre-wrap;background:#fff;border:1px solid var(--line);padding:28px 34px;border-radius:4px;font-family:Georgia,serif;font-size:14px}
@media(max-width:700px){
header{gap:6px 14px;padding:8px 12px}nav{gap:4px 14px;font-size:14px}.who{margin-left:0;width:100%;order:9}.safety,.model{padding:6px 12px;font-size:12px}
main{padding:12px 8px}.card{padding:12px}h1{font-size:19px}.sticky{position:static}.transcript{max-height:38vh}.preview{padding:14px 12px}
table.stack,table.stack tbody,table.stack tr,table.stack td{display:block;width:100%}table.stack th{display:none}
table.stack tr{border-bottom:1px solid var(--line);padding:8px 0}table.stack td{border:none;padding:2px 0}
button,.btn{padding:9px 14px}button.small{padding:6px 10px;font-size:13px}input,select,textarea{font-size:16px}.grid{grid-template-columns:1fr}
}
.card{overflow-x:auto}
.recorder{border:1px solid var(--line);border-radius:8px;padding:12px;margin:10px 0;background:#fafbfc}.recorder[data-recording=recording]{border-color:var(--bad);background:var(--badbg)}.recorder[data-recording=recording] [data-state]{color:var(--bad);font-weight:700}.recorder [data-clock]{font-variant-numeric:tabular-nums;font-weight:600}
.signbox{border:2px solid var(--brand);border-radius:8px;padding:14px;background:#f1f8f9}details summary{cursor:pointer;color:var(--brand)}
`;

/** One small script: clicking a note line shows its words in the transcript. No framework. */
/** Recording in the browser: start, pause, resume, stop, discard. The finished recording is put into the form's file box; nothing is sent until the form is saved. */
/** Sends a recording in parts when the visit is saved, and goes on from where it was after a dropped connection. */
export const UPLOAD_JS = `
(function(){var form=document.querySelector('form[action="/visits"]');if(!form||!window.crypto||!crypto.subtle)return;
var file=form.querySelector('input[type=file][name=file]'),say=document.createElement('p');say.className='muted';say.setAttribute('role','status');form.appendChild(say);
var csrf=form.querySelector('[name=_csrf]').value,busy=false;
function wait(ms){return new Promise(function(r){setTimeout(r,ms)})}
async function ask(url,opt){for(;;){var res;try{res=await fetch(url,opt)}catch(e){say.textContent='The connection dropped. The recording is safe in this page. Trying again...';await wait(3000);continue}
if(res.ok)return res.json();throw new Error('The recording could not be uploaded. Your form is still here; press Save visit to try again.')}}
form.addEventListener('submit',function(e){var f=file&&file.files[0];if(busy){e.preventDefault();return}
if(!f||f.type.indexOf('audio/')!==0||f.size<2097152)return;e.preventDefault();busy=true;
(async function(){try{say.textContent='Preparing the recording...';var buf=await f.arrayBuffer();var hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buf))).map(function(b){return('0'+b.toString(16)).slice(-2)}).join('');
var begin=function(){return ask('/uploads',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded','x-csrf-token':csrf},body:new URLSearchParams({name:f.name,mime:f.type,size:String(f.size),sha256:hash})})};
var up=await begin(),at=up.received;
while(at<f.size){say.textContent='Uploading the recording: '+Math.floor(100*at/f.size)+'%';
var r=await ask('/uploads/'+up.id+'/parts?start='+at,{method:'POST',headers:{'content-type':'application/octet-stream','x-csrf-token':csrf},body:buf.slice(at,Math.min(at+up.part,f.size))});at=r.received}
say.textContent='Uploaded. Turning it into a transcript...';var h=document.createElement('input');h.type='hidden';h.name='uploadId';h.value=up.id;form.appendChild(h);file.value='';form.submit();
}catch(err){busy=false;say.textContent=err.message}})()})})();
`;
export const RECORD_JS = `
(function(){var box=document.getElementById('recorder');if(!box)return;var file=document.querySelector('input[type=file][name=file]');
var state=box.querySelector('[data-state]'),clock=box.querySelector('[data-clock]'),B=function(n){return box.querySelector('[data-do='+n+']')};
var rec=null,chunks=[],stream=null,started=0,paused=0,pausedAt=0,tick=null,discarding=false;
function show(s){box.dataset.recording=s;state.textContent={idle:'Not recording',recording:'RECORDING',paused:'Paused',done:'Recording ready. It will be uploaded when you save the visit.',error:state.textContent}[s];
B('start').hidden=!(s==='idle'||s==='done'||s==='error');B('pause').hidden=s!=='recording';B('resume').hidden=s!=='paused';B('stop').hidden=!(s==='recording'||s==='paused');B('discard').hidden=!(s==='recording'||s==='paused'||s==='done');}
function time(){var ms=(rec&&rec.state==='paused'?pausedAt:Date.now())-started-paused;var t=Math.max(0,Math.floor(ms/1000));clock.textContent=Math.floor(t/60)+':'+('0'+t%60).slice(-2);}
function free(){if(stream)stream.getTracks().forEach(function(t){t.stop()});stream=null;clearInterval(tick);}
function clearFile(){file.value='';}
B('start').onclick=function(){if(!navigator.mediaDevices||!window.MediaRecorder){state.textContent='This browser cannot record. Upload a recording instead.';show('error');return;}
navigator.mediaDevices.getUserMedia({audio:true}).then(function(s){stream=s;chunks=[];discarding=false;clearFile();rec=new MediaRecorder(s);
rec.ondataavailable=function(e){if(e.data&&e.data.size)chunks.push(e.data)};
rec.onstop=function(){free();if(discarding){chunks=[];clock.textContent='0:00';show('idle');return;}
var type=rec.mimeType||'audio/webm',ext=type.indexOf('mp4')>=0?'m4a':type.indexOf('ogg')>=0?'ogg':'webm';var f=new File(chunks,'visit-recording.'+ext,{type:type.split(';')[0]});
var dt=new DataTransfer();dt.items.add(f);file.files=dt.files;box.dataset.bytes=f.size;show('done');};
rec.start(1000);started=Date.now();paused=0;tick=setInterval(time,500);time();show('recording');
}).catch(function(){state.textContent='The microphone could not be used. Allow it for this site, or upload a recording instead.';show('error');});};
B('pause').onclick=function(){if(rec&&rec.state==='recording'){rec.pause();pausedAt=Date.now();show('paused');}};
B('resume').onclick=function(){if(rec&&rec.state==='paused'){rec.resume();paused+=Date.now()-pausedAt;show('recording');}};
B('stop').onclick=function(){if(rec&&rec.state!=='inactive')rec.stop();};
B('discard').onclick=function(){if(rec&&rec.state!=='inactive'){discarding=true;rec.stop();}else{chunks=[];clearFile();clock.textContent='0:00';show('idle');}};
window.addEventListener('beforeunload',function(e){if(box.dataset.recording==='recording'||box.dataset.recording==='paused'){e.preventDefault();e.returnValue='';}});
show('idle');})();
`;

/** Lets a phone add Scribe to its home screen. The worker keeps only the look of the app and one offline page: never a page with anyone's data. */
export const MANIFEST = JSON.stringify({
  name: "Scribe",
  short_name: "Scribe",
  start_url: "/",
  display: "standalone",
  background_color: "#f6f7f9",
  theme_color: "#0b5d6b",
  icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
});
export const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="20" fill="#0b5d6b"/><path d="M26 30h44M26 46h44M26 62h28" stroke="#fff" stroke-width="7" stroke-linecap="round"/></svg>`;
export const PWA_JS = `if('serviceWorker' in navigator){navigator.serviceWorker.register('/sw.js').catch(function(e){console.warn('Scribe could not set up its offline page: '+e.message);});}`;
export const OFFLINE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Offline · Scribe</title><link rel="stylesheet" href="/app.css"></head><body><header><span class="brand">Scribe</span></header><main><div class="card"><h1>You are offline</h1><p>Scribe keeps nothing about patients on this device, so there is nothing to show until the connection to your organisation's server is back.</p><p>A recording in progress on the new-visit page stays in that page until you save it.</p></div></main></body></html>`;
export const SW_JS = `
var SHELL='scribe-shell-1',KEEP=['/app.css','/offline'];
self.addEventListener('install',function(e){e.waitUntil(caches.open(SHELL).then(function(c){return c.addAll(KEEP)}).then(function(){return self.skipWaiting()}));});
self.addEventListener('activate',function(e){e.waitUntil(caches.keys().then(function(k){return Promise.all(k.filter(function(n){return n!==SHELL}).map(function(n){return caches.delete(n)}))}).then(function(){return self.clients.claim()}));});
// Pages are always fetched from the server and never stored. Offline, a page load gets the offline page; the style sheet comes from the shell.
self.addEventListener('fetch',function(e){var r=e.request;if(r.method!=='GET')return;var u=new URL(r.url);
if(r.mode==='navigate'){e.respondWith(fetch(r).catch(function(){return caches.match('/offline')}));return;}
if(u.pathname==='/app.css'){e.respondWith(fetch(r).catch(function(){return caches.match('/app.css')}));}});
`;

export const JS = `
document.addEventListener('click',function(e){var el=e.target.closest('[data-start]');if(!el)return;var t=document.getElementById('transcript');if(!t)return;
var raw=t.dataset.raw||(t.dataset.raw=t.textContent);var s=+el.dataset.start,n=+el.dataset.end;if(!(n>s))return;
var sec=el.dataset.seconds,au=document.getElementById('recording');if(au&&sec!==undefined&&sec!==''){au.currentTime=+sec;au.play().catch(function(){var n=document.getElementById('recording-note');if(n)n.textContent='The recording could not be played from here. Use the player above.';});}
t.textContent='';t.append(raw.slice(0,s));var m=document.createElement('mark');m.textContent=raw.slice(s,n);t.append(m);t.append(raw.slice(n));t.scrollTop=Math.max(0,m.offsetTop-t.offsetTop-t.clientHeight/3);});
`;
