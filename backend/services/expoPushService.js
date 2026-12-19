const sendExpoPush = async (database, userId, notification) => {
  let rows;
  try {
    rows = await database.all('SELECT token_id,expo_push_token FROM expo_push_tokens WHERE user_id=?', [userId]);
  } catch {
    console.warn('[expo push] Token lookup unavailable');
    return;
  }
  if(!rows.length)return;
  const messages=rows.map(row=>({to:row.expo_push_token,sound:'default',title:String(notification.title||'HariOm Kirana').slice(0,100),body:String(notification.body||'').slice(0,220),data:notification.data||{},channelId:'orders'}));
  const chunks=[];
  for(let index=0;index<messages.length;index+=100)chunks.push(messages.slice(index,index+100));
  for(const chunk of chunks){
    try{
      const response=await fetch('https://exp.host/--/api/v2/push/send',{method:'POST',headers:{Accept:'application/json','Accept-Encoding':'gzip, deflate','Content-Type':'application/json'},body:JSON.stringify(chunk),signal:AbortSignal.timeout(5000)});
      if(!response.ok)continue;
      const payload=await response.json();
      for(let index=0;index<(payload.data||[]).length;index++){
        if(payload.data[index]?.details?.error==='DeviceNotRegistered')await database.run('DELETE FROM expo_push_tokens WHERE expo_push_token=?',[chunk[index].to]);
      }
    }catch(error){console.warn('[expo push] delivery failed:',error.message);}
  }
};
module.exports={sendExpoPush};
