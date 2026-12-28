(function(){var g=function(k,d){try{return localStorage.getItem(k)||d}catch(e){return d}};
var t=g('theme','system');if(t!=='system')document.documentElement.dataset.theme=t;
var l=g('lang','ar');document.documentElement.lang=l;document.documentElement.dir=l==='ar'?'rtl':'ltr';})();
