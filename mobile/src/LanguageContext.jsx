import { createContext, useContext, useState } from 'react';
const LanguageContext=createContext(null);
export function LanguageProvider({children}){const [language,setLanguage]=useState('mr');const toggle=()=>setLanguage(value=>value==='mr'?'en':'mr');const text=(marathi,english)=>language==='mr'?marathi:english;return <LanguageContext.Provider value={{language,toggle,text}}>{children}</LanguageContext.Provider>;}
export const useLanguage=()=>useContext(LanguageContext)||{language:'mr',toggle:()=>{},text:(mr)=>mr};
