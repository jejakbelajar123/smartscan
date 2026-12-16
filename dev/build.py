"""Build index.html (PWA) dari sumber di dev/.

    python3 dev/build.py            # tulis ulang index.html; naikkan versi cache sw.js bila isi berubah

Sumber:
  dev/ui/ui.html          tampilan + logika UI, punya penanda /*CORE*/ dan /*PWA*/
  dev/engine-js/core.js   mesin ukur (JavaScript) yang disisipkan di /*CORE*/
"""
import re, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
s = (ROOT / 'dev/ui/ui.html').read_text()
core = (ROOT / 'dev/engine-js/core.js').read_text()
core = core[:core.index('if (typeof module')]          # baris ekspor Node tidak ikut ke browser
p = s.replace('/*CORE*/', core)
p = p.replace('<link rel="preconnect" href="https://fonts.googleapis.com">', """<link rel="manifest" href="./manifest.json">
<meta name="theme-color" content="#0072C6">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="Smart-Scan">
<link rel="icon" type="image/png" sizes="192x192" href="./icon-192.png">
<link rel="apple-touch-icon" href="./apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">""", 1)
p = p.replace('/*PWA*/', '''// ===== PWA: service worker + tombol/banner pasang aplikasi =====
if('serviceWorker' in navigator){window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(err=>console.warn('SW gagal:',err)))}
const ua=navigator.userAgent;
const isIOS=/iphone|ipad|ipod/i.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const isAndroid=/android/i.test(ua);
const inApp=/FBAN|FBAV|Instagram|Line\\/|WhatsApp|TikTok|MicroMessenger|; wv\\)/i.test(ua);
const isSamsung=/SamsungBrowser/i.test(ua);
const installed=()=>['standalone','fullscreen','minimal-ui'].some(m=>matchMedia('(display-mode: '+m+')').matches)||navigator.standalone===true||document.referrer.startsWith('android-app://');
let installPrompt=null;
const bDismissed=()=>{try{return localStorage.getItem('ss_banner_off')==='1'}catch(e){return false}};
function instUI(){const show=!installed();$('btnInstall').hidden=!show;$('instBanner').hidden=!show||bDismissed()}
function instHelp(){
  let sub='Ikuti langkah berikut untuk menambahkan PINTAR Smart-Scan ke layar utama.',L=[];
  if(inApp){sub='Browser di dalam aplikasi ini (WhatsApp, Instagram, dll.) tidak bisa memasang aplikasi.';
    L=[['Buka di browser utama','Ketuk menu ⋮ atau ··· di pojok, lalu pilih “Buka di Chrome” (Android) atau “Buka di Safari” (iPhone).'],['Pasang dari sana','Setelah terbuka di browser utama, ketuk tombol Pasang di halaman ini.']]}
  else if(isIOS){L=[['Buka di Safari','Pemasangan di iPhone/iPad hanya bisa lewat Safari.'],['Ketuk ikon Bagikan','Ikon kotak dengan panah ke atas di bagian bawah atau atas layar.'],['Pilih “Tambah ke Layar Utama”','Gulir daftar menu bila belum terlihat, lalu ketuk Tambah.']]}
  else if(isSamsung){L=[['Ketuk menu ☰','Di bagian bawah layar Samsung Internet.'],['Pilih “Tambahkan halaman ke”','Lalu pilih “Layar Utama” (Home screen).']]}
  else if(isAndroid){L=[['Ketuk menu ⋮','Di pojok kanan atas Chrome.'],['Pilih “Instal aplikasi”','Atau “Tambahkan ke layar utama” bila pilihan instal belum muncul.'],['Ketuk Instal','Ikon PINTAR Smart-Scan akan muncul di layar utama HP.']]}
  else{sub='Aplikasi ini dirancang untuk HP. Di komputer, Anda juga bisa memasangnya:';L=[['Chrome atau Edge','Klik ikon instal (layar dengan panah) di ujung kanan kolom alamat, atau menu ⋮ → “Instal PINTAR Smart-Scan”.'],['Untuk HP','Buka alamat halaman ini di HP Anda, lalu ketuk tombol Pasang.']]}
  $('instSub').textContent=sub;
  $('instSteps').innerHTML=L.map((x,i)=>`<li><i>${i+1}</i><span><b>${x[0]}</b>${x[1]}</span></li>`).join('');
  $('instHelp').hidden=false;
}
async function doInstall(){
  if(installPrompt){installPrompt.prompt();const {outcome}=await installPrompt.userChoice;installPrompt=null;if(outcome==='accepted')toast('Memasang aplikasi…');return}
  instHelp();
}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;instUI()});
window.addEventListener('appinstalled',()=>{installPrompt=null;$('btnInstall').hidden=true;$('instBanner').hidden=true;toast('Aplikasi berhasil dipasang')});
try{matchMedia('(display-mode: standalone)').addEventListener('change',instUI)}catch(e){}
$('btnInstall').onclick=doInstall;$('bannerInstall').onclick=doInstall;
$('bannerClose').onclick=()=>{$('instBanner').hidden=true;try{localStorage.setItem('ss_banner_off','1')}catch(e){}};
instUI();''')
assert 'beforeinstallprompt' in p and 'manifest.json' in p
out = ROOT / 'index.html'
old = out.read_text() if out.exists() else ''
if p != old:
    out.write_text(p)
    sw = (ROOT / 'sw.js').read_text()
    m = re.search(r"smartscan-v(\d+)", sw)
    new = f"smartscan-v{int(m.group(1)) + 1}"
    (ROOT / 'sw.js').write_text(sw.replace(m.group(0), new))
    print('index.html diperbarui, cache sw.js ->', new)
else:
    print('index.html tidak berubah')
