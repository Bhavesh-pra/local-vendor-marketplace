import {useEffect,useState,useRef} from 'react';
import {Button} from './shoppingUI';
export function Camera({scan}){
 const [active,start]=useState(false),[error,warn]=useState(false);
 const video=useRef(),onScan=useRef(scan);
 useEffect(()=>{onScan.current=scan},[scan]);
 useEffect(()=>{
  if(!active)return;
  let stopped=false,controls;
  import('@zxing/browser').then(async({BrowserMultiFormatReader})=>{
   if(stopped)return;
   controls=await new BrowserMultiFormatReader().decodeFromConstraints({audio:false,video:{facingMode:{ideal:'environment'}}},video.current,(result,_,c)=>{
     if(result&&!stopped){stopped=true;c.stop();start(false);onScan.current(result.getText())}
   });
   if(stopped)controls.stop()
  }).catch(()=>{if(!stopped){warn(true);start(false)}});
  return()=>{stopped=true;controls?.stop()};
 },[active]);
 return <div>{active&&<video ref={video} muted playsInline style={{maxWidth:'100%',maxHeight:260}}/>}
 <Button title={active?'Close camera':'Scan barcode'} action={()=>{warn(false);start(!active)}}/>
 {error&&<p>Camera unavailable. Check permission or enter the barcode.</p>}</div>;
}
