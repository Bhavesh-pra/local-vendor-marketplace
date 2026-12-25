import {useState,useRef} from 'react';
import {useLanguage} from './LanguageContext';
import {View,Share} from 'react-native';
import {CameraView,useCameraPermissions} from 'expo-camera';
import {randomUUID} from 'expo-crypto';
import {File,Paths} from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as Picker from 'expo-document-picker';
import {Button,Label} from './shoppingUI';
export {api} from './api';
export const uuid=randomUUID;
const file=k=>new File(Paths.document,k+'.json');
export function read(k){const f=file(k);return f.exists?JSON.parse(f.textSync()):null}
export function store(k,data){const f=file(k);if(!f.exists)f.create();f.write(JSON.stringify(data))}
export async function download(base64,name){
 const f=new File(Paths.cache,name+'.xlsx');if(!f.exists)f.create();f.write(base64,{encoding:'base64'});
 await Sharing.shareAsync(f.uri,{mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
export async function upload(){
 const result=await Picker.getDocumentAsync({type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',copyToCacheDirectory:true});
 if(result.canceled)return null;
 const f=new File(result.assets[0].uri);if(f.size>500000)throw Error('Use a workbook under 500 KB');
 return f.base64();
}
export const share=text=>Share.share({message:text});
export const print=html=>Print.printAsync({html});
export async function pdf(html){const {uri}=await Print.printToFileAsync({html});await Sharing.shareAsync(uri,{mimeType:'application/pdf'})}
export function Camera({scan}){
 const {text}=useLanguage();
 const [error,warn]=useState(false);
 const [permission,request]=useCameraPermissions(),[active,set]=useState(false),lock=useRef(false);
 if(!active)return <View><Button title={text('बारकोड स्कॅन','Scan barcode','बारकोड स्कैन')} action={async()=>{try{warn(false);if(permission?.granted||(await request()).granted){lock.current=false;set(true)}else warn(true)}catch{warn(true)}}}/>{(error||permission?.canAskAgain===false&&!permission.granted)&&<Label warn>{text('कॅमेरा परवानगी तपासा','Check camera permission or use manual entry','कैमरे की अनुमति जाँचें')}</Label>}</View>;
 return <View><CameraView onMountError={()=>{warn(true);set(false)}} style={{height:240}} facing="back" barcodeScannerSettings={{barcodeTypes:['ean13','ean8','upc_a','upc_e','code128','code39','qr']}} onBarcodeScanned={({data})=>{if(lock.current)return;lock.current=true;set(false);scan(data)}}/><Button title={text('कॅमेरा बंद','Close camera','कैमरा बंद करें')} action={()=>set(false)}/></View>
}
