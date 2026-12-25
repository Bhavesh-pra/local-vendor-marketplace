export {default as api} from './lib/axios';
export const uuid=()=>crypto.randomUUID();
export const read=k=>JSON.parse(localStorage.getItem(k)||'null');
export const store=(k,d)=>localStorage.setItem(k,JSON.stringify(d));
export function download(base64,name){
 const link=document.createElement('a');
 const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
 link.href=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
 link.download=name+'.xlsx';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}
export function upload(){return new Promise((resolve,reject)=>{
 const input=document.createElement('input');input.type='file';input.accept='.xlsx';
 input.oncancel=()=>resolve(null);
 input.onchange=()=>{const f=input.files[0];if(!f)return resolve(null);if(f.size>500000)return reject(Error('Use a workbook under 500 KB.'));
 const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(Error('Cannot open workbook'));reader.readAsDataURL(f)};
 input.click();
})}
export function print(html){
 const w=window.open('','_blank','width=500,height=680');if(!w)throw Error('Allow the print window.');
 w.opener=null;w.document.write(html);w.document.close();w.focus();w.print();
}
export const pdf=print;
export function share(text){
 if(navigator.share)return navigator.share({text});
 window.open('https://wa.me/?text='+encodeURIComponent(text),'_blank','noopener,noreferrer');
}
