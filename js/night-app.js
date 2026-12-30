/* Inserted by build_night.js at the end of app.js's closure, so it can reach views and SKINS. */
{
Object.assign(SKINS.find(x=>x[0]==='royal'),['royal','ليلة الماتش','Match night','#05070d','#b6ff2e']);
applySkin(curSkin());
const link=/<a class="btn ghost" href="#\/register">[\s\S]*?<\/a>/;
for(const v of['me','help']){const f=views[v];views[v]=()=>f().replace(link,'')}
const matches=views.matches;
views.matches=()=>matches()+`<a class="regbanner" href="#/register"><b>${t('register')}</b><span>${lang==='ar'?'ابعت طلب انضمام فريقك للدوري':'Send a request to join the league'}</span></a>`;
}
