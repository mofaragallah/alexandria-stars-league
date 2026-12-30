'use strict';
/* Scoreboard flip: digits turn when a score first appears and whenever it changes. */
(()=>{
const main=document.querySelector('#main'),seen=new Map();
const run=()=>{
  if(document.documentElement.dataset.skin!=='royal'||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  main.querySelectorAll('.score').forEach((s,n)=>{
    const card=s.closest('.match'),id=(card?.getAttribute('href')||location.hash)+'|'+(card?'':n);
    s.querySelectorAll('span:not([aria-hidden])').forEach((d,i)=>{
      const k=id+'|'+i;if(seen.get(k)===d.textContent)return;
      seen.set(k,d.textContent);
      d.animate?.([{transform:'perspective(200px) rotateX(-90deg)'},{transform:'perspective(200px) rotateX(0)'}],{duration:450,delay:i*40,easing:'cubic-bezier(.2,.8,.2,1)',fill:'backwards'});
    });
  });
};
new MutationObserver(run).observe(main,{childList:true,subtree:true});
run();
})();
