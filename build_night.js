// Runs after the files are copied to public/: Phosphor duotone icons, then the night stylesheet and script.
const fs=require('fs');
const map={palette:'palette',gear:'sliders',chat:'chat',cal:'calendar-blank',table:'list-numbers',chart:'chart-bar',news:'newspaper',user:'user',admin:'shield',star:'star',back:'caret-right',next:'caret-left',play:'play',pin:'push-pin',map:'map-pin',up:'arrow-up',down:'arrow-down',bell:'bell',team:'users',x:'x',ext:'arrow-square-out',plus:'plus'};
const icons={};
for(const[k,v]of Object.entries(map)){
  const svg=fs.readFileSync(`node_modules/@phosphor-icons/core/assets/duotone/${v}-duotone.svg`,'utf8');
  icons[k]=`<g transform="scale(.09375)">${svg.replace(/^<svg[^>]*>|<\/svg>\s*$/g,'')}</g>`;
}
const old=fs.readFileSync('js/icons.js','utf8');
const missing=[...old.matchAll(/"(\w+)":"</g)].map(m=>m[1]).filter(k=>!icons[k]);
if(missing.length)throw new Error('Unmapped icons: '+missing);
fs.writeFileSync('public/js/icons.js',`window.ICONS=${JSON.stringify(icons)};\n`);
for(const f of['index.html','assistant.html']){
  let h=fs.readFileSync('public/'+f,'utf8').replace('</head>','<link rel="stylesheet" href="css/night.css">\n</head>');
  if(f==='index.html')h=h.replace('</body>','<script src="js/night.js"></script>\n</body>');
  fs.writeFileSync('public/'+f,h);
}
const app=fs.readFileSync('public/js/app.js','utf8'),end=app.lastIndexOf('})();');
if(end<0)throw new Error('app.js closure end not found');
fs.writeFileSync('public/js/app.js',app.slice(0,end)+fs.readFileSync('js/night-app.js','utf8')+app.slice(end));
