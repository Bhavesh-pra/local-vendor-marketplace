import { createContext, useCallback, useContext, useState } from 'react';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const key = 'hariom_language';
const LanguageContext = createContext({ language: 'en', toggle: () => {}, text: (_, en) => en });

function initialLanguage() {
  try {
    const saved = Platform.OS === 'web' ? localStorage.getItem(key) : SecureStore.getItem(key);
    return saved === 'mr' ? 'mr' : 'en';
  } catch { return 'en'; }
}

export function LanguageProvider({ children }) {
  const [language, setLanguage] = useState(initialLanguage);
  const text = useCallback((mr, en) => language === 'mr' ? mr : en, [language]);
  const toggle = () => {
    const next = language === 'mr' ? 'en' : 'mr';
    setLanguage(next);
    try {
      if (Platform.OS === 'web') localStorage.setItem(key, next);
      else SecureStore.setItem(key, next);
    } catch { /* Allow session-only selection if device storage is unavailable. */ }
  };
  return <LanguageContext.Provider value={{ language, toggle, text }}>{children}</LanguageContext.Provider>;
}
export const useLanguage = () => useContext(LanguageContext);
