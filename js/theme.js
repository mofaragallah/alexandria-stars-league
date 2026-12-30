(function(){var g=function(k,d){try{return localStorage.getItem(k)||d}catch(e){return d}};
var t=g('theme','system');if(t!=='system')document.documentElement.dataset.theme=t;
var k=g('skin','pitch');if(k!=='pitch')document.documentElement.dataset.skin=k;
var l=g('lang','ar');document.documentElement.lang=l;document.documentElement.dir=l==='ar'?'rtl':'ltr';})();
