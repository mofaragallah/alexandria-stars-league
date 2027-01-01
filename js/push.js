/* Push notifications, Android app only. Does nothing in a normal browser. */
(function(){
const P=window.Capacitor?.Plugins,push=P?.PushNotifications;
if(!push||!P.PushSupport)return;
let token='';
const save=async()=>{
  if(!token)return;
  const{data}=await App.sb.auth.getSession();
  if(!data.session)return;
  const{error}=await App.sb.rpc('register_push_token',{p_token:token,p_platform:'android'});
  if(error)console.warn('push token not saved',error.message);
};
(async()=>{
  if(!(await P.PushSupport.isAvailable()).available)return;
  await push.addListener('registration',t=>{token=t.value;save()});
  await push.addListener('registrationError',e=>console.warn('push registration',e.error));
  // A push that arrives while the app is open updates the unread badge at once.
  await push.addListener('pushNotificationReceived',()=>window.Account.refresh());
  await push.addListener('pushNotificationActionPerformed',a=>{
    const route=a.notification?.data?.route;
    if(typeof route==='string'&&route.startsWith('#/'))location.hash=route;
  });
  App.sb.auth.onAuthStateChange(e=>{if(e==='SIGNED_IN')setTimeout(save,0)});
  let p=await push.checkPermissions();
  if(p.receive==='prompt')p=await push.requestPermissions();
  if(p.receive==='granted')await push.register();
})().catch(e=>console.warn('push',e));
})();
