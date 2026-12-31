'use strict';
/* Player photos: the uploader picks the square the site shows, and the whole picture is kept beside it.
   `…-crop.jpg` is what photo_url points to; `…-full.jpg` is the same upload, uncropped. */
window.Photo=(()=>{
const L=(ar,en)=>App.lang==='ar'?ar:en;
const VIEW=560,OUT=800,FULL=1600,ZOOM=5;
const full=u=>u.replace(/-crop\.jpg$/,'-full.jpg');

// The source square, kept inside the picture.
function box(s){
  const side=Math.min(s.img.width,s.img.height)/s.z,keep=(v,max)=>Math.min(max-side/2,Math.max(side/2,v));
  s.x=keep(s.x,s.img.width);s.y=keep(s.y,s.img.height);
  return[s.x-side/2,s.y-side/2,side];
}
function draw(s){
  const[x,y,side]=box(s);
  s.ctx.clearRect(0,0,VIEW,VIEW);s.ctx.drawImage(s.img,x,y,side,side,0,0,VIEW,VIEW);
  s.low.hidden=side>=300;
}
async function choose(input){
  const form=input.form;form.querySelector('.cropper')?.remove();input._crop=null;
  const file=input.files[0];if(!file)return;
  let img;
  try{if(!/^image\/(jpeg|png|webp)$/.test(file.type))throw 0;img=await createImageBitmap(file)}
  catch{input.value='';return App.say(L('اختار صورة JPG أو PNG أو WebP سليمة.','Choose a readable JPG, PNG or WebP image.'))}
  if(input.files[0]!==file)return; // another file was picked while this one was loading
  const el=document.createElement('div');el.className='cropper';
  el.innerHTML=`<p class="meta">${L('اسحب الصورة وكبّرها لحد ما الوش يبقى جوه الدايرة. الصورة الكاملة بتتحفظ برضه.','Drag and zoom until the face sits in the circle. The full picture is kept too.')}</p>
  <div class="frame"><canvas width="${VIEW}" height="${VIEW}" tabindex="0" role="img" aria-label="${L('الجزء اللي هيظهر. حرّكه بالأسهم.','The part that will show. Move it with the arrow keys.')}"></canvas></div>
  <label>${L('تكبير','Zoom')}<input type="range" min="1" max="${ZOOM}" step="0.01" value="1" dir="ltr"></label>
  <p class="meta low" hidden>${L('الجزء ده صغير وممكن يبان مش واضح. قلّل التكبير أو اختار صورة أكبر.','This part is small and may look blurry. Zoom out or pick a larger photo.')}</p>`;
  input.closest('.two').after(el);
  const canvas=el.querySelector('canvas'),zoom=el.querySelector('input');
  // Portraits start near the top, where the face usually is.
  const s=input._crop={img,z:1,x:img.width/2,y:img.height>img.width?img.width/2+(img.height-img.width)*.2:img.height/2,ctx:canvas.getContext('2d'),low:el.querySelector('.low')};
  const move=(dx,dy)=>{const k=box(s)[2]/canvas.clientWidth;s.x-=dx*k;s.y-=dy*k;draw(s)};
  let at=null;
  canvas.onpointerdown=e=>{at=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId)};
  canvas.onpointermove=e=>{if(!at)return;move(e.clientX-at[0],e.clientY-at[1]);at=[e.clientX,e.clientY]};
  canvas.onpointerup=canvas.onpointercancel=()=>at=null;
  canvas.onkeydown=e=>{const d={ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,-10],ArrowDown:[0,10]}[e.key];if(d){e.preventDefault();move(...d)}};
  zoom.oninput=()=>{s.z=+zoom.value;draw(s)};
  draw(s);
}
const jpeg=(img,sx,sy,sw,sh,w,h,q)=>{
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,w,h);g.drawImage(img,sx,sy,sw,sh,0,0,w,h);
  return new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(new Error('encode')),'image/jpeg',q));
};
/* The two files to store for the picture chosen in this input. */
async function files(input){
  await input._ready;
  const s=input._crop;if(!s)throw new Error('no photo');
  const[x,y,side]=box(s),{width:W,height:H}=s.img,k=Math.min(1,FULL/Math.max(W,H)),out=Math.max(1,Math.min(OUT,Math.round(side)));
  return{crop:await jpeg(s.img,x,y,side,side,out,out,.9),full:await jpeg(s.img,0,0,W,H,Math.round(W*k),Math.round(H*k),.88)};
}
document.addEventListener('change',e=>{if(e.target.matches('input[type=file][name=photo]'))e.target._ready=choose(e.target)});
/* A sheet over the blurred page that animates in and out. Esc, the X and the backdrop all close it. */
function sheet(html,cls,label){
  const d=document.createElement('dialog'),toast=document.getElementById('toast'),home=toast.parentNode,next=toast.nextSibling;
  d.className='sheet '+cls;d.setAttribute('aria-label',label);
  d.innerHTML=`<button type="button" class="sheet-x" aria-label="${L('قفل','Close')}">×</button>${html}`;
  let leaving=false;
  d.shut=()=>{if(leaving)return;leaving=true;d.classList.add('closing');setTimeout(()=>d.close(),matchMedia('(prefers-reduced-motion: reduce)').matches?0:200)};
  d.querySelector('.sheet-x').onclick=d.shut;
  d.addEventListener('click',e=>{if(e.target===d)d.shut()});
  d.addEventListener('cancel',e=>{e.preventDefault();d.shut()});
  const route=()=>d.shut();addEventListener('hashchange',route);
  d.addEventListener('close',()=>{removeEventListener('hashchange',route);home.insertBefore(toast,next);d.remove()});
  // The toast moves inside while open, otherwise the backdrop would cover error messages.
  document.body.append(d);d.append(toast);d.showModal();return d;
}
document.addEventListener('click',e=>{
  const a=e.target.closest('a.pphoto');if(!a||e.ctrlKey||e.metaKey||e.shiftKey)return;
  e.preventDefault();
  const thumb=a.querySelector('img'),d=sheet('<img>','viewer',thumb.alt),img=d.querySelector('img');
  img.alt=thumb.alt;img.onerror=()=>{img.onerror=null;img.src=thumb.src};img.src=a.href;
});
return{files,full,sheet};
})();
