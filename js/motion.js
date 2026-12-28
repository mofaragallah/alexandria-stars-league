'use strict';
/* Motion only. The page never slides or blanks between views; items appear once, when the site first opens. */
(()=>{
const main=document.querySelector('#main');
const off=()=>matchMedia('(prefers-reduced-motion: reduce)').matches||!main.animate;
const EASE='cubic-bezier(.2,.8,.2,1)';
const counted=new Set();
let page=null;
function count(el){
  const end=+el.textContent,t0=performance.now();
  if(!/^\d+$/.test(el.textContent.trim())||end<2)return;
  const step=now=>{const k=Math.min(1,(now-t0)/500);el.textContent=Math.round(end*(1-(1-k)**3));if(k<1&&el.isConnected)requestAnimationFrame(step);else el.textContent=end};
  el.textContent=0;requestAnimationFrame(step);
}
function enter(){
  if(main.querySelector('[aria-busy]'))return;
  const now=location.hash||'#/matches';
  if(now===page||off()){page=now;return}
  const first=page===null;page=now;
  if(first)[...main.children].slice(0,8).forEach((el,i)=>el.animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'}],{duration:260,delay:i*35,easing:EASE,fill:'backwards'}));
  else{
    main.animate([{opacity:.45},{opacity:1}],{duration:160,easing:'ease-out'});
    document.querySelector('#nav a[aria-current] svg')?.animate([{transform:'scale(.7)'},{transform:'scale(1)'}],{duration:280,easing:'cubic-bezier(.2,1.6,.4,1)'});
  }
  // Statistics count up the first time they are opened.
  if(now.startsWith('#/stats')&&!counted.has(now)){counted.add(now);main.querySelectorAll('.box>.row>b').forEach(count)}
}
new MutationObserver(enter).observe(main,{childList:true});
document.addEventListener('pointerdown',e=>{
  const b=e.target.closest('.btn,.seg>*,.tile,#nav a');if(!b||off())return;
  const r=b.getBoundingClientRect(),d=Math.max(r.width,r.height)*2,dot=document.createElement('span');
  dot.className='ripple';dot.style.cssText=`width:${d}px;height:${d}px;left:${e.clientX-r.left-d/2}px;top:${e.clientY-r.top-d/2}px`;
  b.classList.add('rippling');b.append(dot);
  dot.animate([{transform:'scale(0)',opacity:.2},{transform:'scale(1)',opacity:0}],{duration:400,easing:'ease-out'}).onfinish=()=>dot.remove();
});
})();
