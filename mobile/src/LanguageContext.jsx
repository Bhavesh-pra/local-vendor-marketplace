import hindi from './hi.json';
import { Modal, Platform, Pressable, Text, View } from 'react-native';
import { createContext, useCallback, useContext, useState } from 'react';
import * as SecureStore from 'expo-secure-store';

const key = 'hariom_language';
const LanguageContext = createContext({ language: 'en', toggle: () => {}, text: (_, en) => en });

function initialLanguage() {
  try {
    const saved = Platform.OS === 'web' ? localStorage.getItem(key) : SecureStore.getItem(key);
    return ['mr','hi'].includes(saved) ? saved : 'en';
  } catch { return 'en'; }
}

export function LanguageProvider({ children }) {
  const [language, setLanguage] = useState(initialLanguage);
  const text = useCallback((mr, en, hi) => {
    if (language === 'mr') return mr;
    if (language !== 'hi') return en;
    return hi ?? hindi[en] ?? en;
  }, [language]);
  const choose = useCallback(next => {
    setLanguage(next);
    try {
      if (Platform.OS === 'web') localStorage.setItem(key, next);
      else SecureStore.setItem(key, next);
    } catch { /* Keep this session's preference. */ }
  }, []);
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen(value => !value), []);
  return <LanguageContext.Provider value={{ language, toggle, text }}>
    {children}
    <Modal visible={open} transparent animationType="fade" onRequestClose={toggle}>
      <View style={{flex:1,justifyContent:'center',alignItems:'center',backgroundColor:'rgba(12,39,32,0.48)'}}>
        <View accessibilityViewIsModal style={{width:'86%',maxWidth:365,padding:20,backgroundColor:'white',borderRadius:20}}>
          <Text accessibilityRole="header" style={{fontSize:19,fontWeight:'700',marginBottom:15,color:'#174f40'}}>Language · भाषा</Text>
          {Object.entries({en:'English',mr:'मराठी',hi:'हिन्दी'}).map(([id,name]) =>
            <Pressable key={id} accessibilityRole="radio" accessibilityState={{checked:id===language}}
              onPress={()=>{choose(id);setOpen(false);}}
              style={{padding:14,borderRadius:10,backgroundColor:id===language?'#e6f4ed':'white'}}>
              <Text style={{fontSize:18,color:'#174f40'}}>{name}{id===language?'  ✓':''}</Text>
            </Pressable>)}
          <Pressable accessibilityRole="button" onPress={toggle} style={{padding:14,alignSelf:'flex-end'}}>
            <Text style={{color:'#174f40',fontWeight:'700'}}>{text('बंद करा','Close','बंद करें')}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  </LanguageContext.Provider>;
}
export const useLanguage = () => useContext(LanguageContext);
