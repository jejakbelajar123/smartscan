// Adegan sulit sintetis: latar kayu/kain, cahaya miring, bayangan, silau, benda lain, gelap
function rnd(seed){let s=seed;return()=>((s=Math.imul(s^s>>>15,1|s)+0x6D2B79F5|0,((s^s>>>14)>>>0)/4294967296))}
function scene(o){
  const w=1000,h=760,data=new Uint8ClampedArray(w*h*4),R=rnd(o.seed||7);
  const L=o.L||151,s=4.2,ang=(o.ang??8)*Math.PI/180,c=Math.cos(ang),sn=Math.sin(ang);
  const cx=o.cx??w*0.48,cy=o.cy??h*0.5; let inside=0; const isNote=new Uint8Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4,p=y*w+x;
    // latar
    let r,g,b;
    if(o.bg==='kayu'){const t=Math.sin(x/9+Math.sin(y/40)*3)*0.5+0.5,n=(R()-.5)*18;r=120+50*t+n;g=78+30*t+n;b=45+15*t+n}
    else if(o.bg==='kain'){const t=((Math.floor(x/18)+Math.floor(y/18))&1),n=(R()-.5)*16;r=t?70:150;g=t?90:150;b=t?110:140;r+=n;g+=n;b+=n}
    else if(o.bg==='putih'){const n=(R()-.5)*10;r=225+n;g=224+n;b=220+n}
    else {const n=(R()-.5)*14;r=40+n;g=42+n;b=46+n}
    // benda lain
    if(o.obj){ if(x>20&&x<130&&y>60&&y<400){r=20;g=24;b=30} // HP hitam
      if(Math.abs((y-650)-(x-600)*0.15)<7&&x>560&&x<900){r=30;g=60;b=200} } // pulpen biru
    // bayangan uang
    const dxs=x-cx-(o.shadow?14:0),dys=y-cy-(o.shadow?14:0);
    const us=(dxs*c+dys*sn)/s+L/2,vs=(-dxs*sn+dys*c)/s+32.5;
    if(o.shadow&&us>=0&&us<=L*(1-(o.cut||0))&&vs>=0&&vs<=65){r*=.55;g*=.55;b*=.55}
    // uang
    const dx=x-cx,dy=y-cy,u=(dx*c+dy*sn)/s+L/2,v=(-dx*sn+dy*c)/s+32.5;
    let on=u>=0&&u<=L&&v>=0&&v<=65;
    if(on&&o.cut){const e=L*(1-o.cut)+Math.sin(v*0.9)*3;on=u<=e}
    if(on){inside++;isNote[p]=1;const col=o.col||[196,56,60];
      const wm=Math.hypot(u-L*0.8,v-32)<13;
      r=wm?232:col[0]+25*Math.sin(u/6);g=wm?228:col[1]+20*Math.cos(v/5);b=wm?222:col[2]+20*Math.sin((u+v)/8);
      if(o.glare&&Math.hypot(u-L*0.35,v-30)<12){r=g=b=252}}
    // pencahayaan miring + gelap
    const lit=(o.grad?0.55+0.75*(x/w):1)*(o.dark?0.28:1)*(o.bright?1.35:1);
    data[i]=r*lit;data[i+1]=g*lit;data[i+2]=b*lit;data[i+3]=255;
  }
  return {img:{data,width:w,height:h},truePct:100*inside/(L*65*s*s),L};
}
module.exports={scene};
