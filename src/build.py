"""Makes the offline version in ../docs from the app in ../app."""
import json,hashlib,re,shutil,pathlib
H=pathlib.Path(__file__).parent;A=H/'../app';O=H/'../docs'
shutil.rmtree(O,ignore_errors=True);(O/'logo').mkdir(parents=True)
s=(A/'app.js').read_text()
def sub(a,b,n=1):
    global s
    assert s.count(a)==n,(s.count(a),a[:80]);s=s.replace(a,b)
# no chat here: it needs a Claude account
i=s.index('<button data-a="ask" class="askb"');j=s.index('</button>',i)+9;s=s[:i]+s[j:]
sub("""$('#app').innerHTML='<p class="load">Sign in to Claude in this browser to see your log.</p>';return}""","LWB.login($('#app'));return}")
sub("Still connecting. If this stays, check that you’re online and signed in to Claude.","Getting your log. This first time needs internet.")
sub("Open this page from your Claude account to see your log.","The app did not load fully. Open it again.")
sub("""<p class="dim small" style="margin-top:14px">${dirty.size?dirty.size+' changes waiting to sync':'Everything is saved to your account'}</p>""",
"""<h2>Account</h2><div class="list">${LWB.needIn?item('lwbIn','Sign in again','To keep syncing'):''}${item('lwbOut','Sign out',LWB.email||'')}</div><p class="dim small sync" data-sync="all" style="margin-top:14px"></p>""")
sub("""${item('exp','Export sets','CSV for a spreadsheet','data-k="csv"')}""","""${item('exp','Export sets','CSV for a spreadsheet','data-k="csv"')}${item('lwbRe','Restore from a backup','Bring in a log you saved')}""")
sub("exInfo:e=>open('","lwbOut:()=>LWB.signOut(),lwbIn:()=>{$('#tabs').innerHTML='';LWB.login($('#app'))},lwbRe:()=>LWB.restore(),exInfo:e=>open('")
# a line on Today only while something is not synced; a restore button while the log is empty
i=s.index("${d==t&&!a?myWk():''}<div class=\"mts\">");s=s[:i]+"""<p class="sync top" data-sync="late"></p>${!all().length?`<div class="list">${item('lwbRe','Restore your log','Choose the backup file from the first app')}</div>`:''}"""+s[i:]
sub("window.claude?.hot?.ready?","LWB.toast=toast;window.claude?.hot?.ready?")
(O/'app.js').write_text(s)
c=(A/'app.css').read_text()
c+="""@font-face{font-family:Manrope;src:url(manrope.woff2) format('woff2');font-weight:200 800;font-display:swap}
.sync:empty{display:none}.sync{color:var(--dim);font-size:13px;margin:0}.sync.top{margin:12px 2px 0}.sync[data-s=wait]:before,.sync[data-s=in]:before{content:'';display:inline-block;width:7px;height:7px;border-radius:9px;background:#d99a1c;margin-right:7px;vertical-align:1px}
.login{max-width:360px;margin:9vh auto 0;display:grid;gap:14px}.login img{width:84px;height:84px;border-radius:22px;box-shadow:var(--sh)}.login p{margin:0}.login .err{color:var(--red);min-height:22px}
"""
(O/'app.css').write_text(c)
for f in('store.js','config.js'):shutil.copy(H/f,O/f)
shutil.copy(A/'exercises.json',O)
shutil.copy(H/'manrope.woff2',O)
for f in('icon.webp','white.webp','red.webp','icon-180.png'):shutil.copy(A/'logo'/f,O/'logo'/f)
for f in('icon-192.png','icon-512.png'):shutil.copy(H/f,O/'logo'/f)
(O/'manifest.webmanifest').write_text(json.dumps(dict(name='LightweightBaby',short_name='LightweightBaby',id='./',start_url='./',scope='./',display='standalone',background_color='#0e0d10',theme_color='#0e0d10',icons=[dict(src=f'logo/icon-{n}.png',sizes=f'{n}x{n}',type='image/png',purpose=p) for n in(192,512) for p in('any','maskable')]),indent=1))
(O/'index.html').write_text("""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>LightweightBaby</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'self';style-src 'self' 'unsafe-inline';img-src 'self' data: blob:;media-src 'self' data: blob:;connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com;object-src 'none';base-uri 'none';form-action 'none'">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="apple-mobile-web-app-title" content="LightweightBaby"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes">
<meta name="theme-color" content="#fbe3e2" media="(prefers-color-scheme:light)"><meta name="theme-color" content="#2a0c10" media="(prefers-color-scheme:dark)">
<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="logo/icon-192.png"><link rel="apple-touch-icon" href="logo/icon-180.png">
<link rel="stylesheet" href="app.css"></head><body>
<main id="app"><p class="load">Opening your training log…</p></main>
<div id="rest" hidden></div>
<nav id="tabs"></nav>
<div id="shade" hidden><section id="sheet" role="dialog" aria-modal="true" tabindex="-1"></section></div>
<div id="toast" role="status"></div>
<script src="config.js"></script><script src="store.js"></script><script src="app.js"></script></body></html>
""")
(O/'.nojekyll').write_text('')
fs=sorted(str(p.relative_to(O)) for p in O.rglob('*') if p.is_file() and p.name!='.nojekyll')
v=hashlib.sha256(b''.join((O/f).read_bytes() for f in fs)).hexdigest()[:12]
(O/'sw.js').write_text((H/'sw.js').read_text().replace('__V__',v).replace('__F__',json.dumps(['./']+[f for f in fs if f!='index.html'])))
print('built',v,sum((O/f).stat().st_size for f in fs)//1024,'KB')
