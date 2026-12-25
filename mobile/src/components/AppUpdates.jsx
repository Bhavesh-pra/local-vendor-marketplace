import { useEffect } from 'react';
import { AppState, Alert, Linking, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { useLanguage } from '../LanguageContext';
import { ActionButton } from './UI';

const site = 'https://hariom-kirana.vercel.app';
const dismissed = 'dismissedAndroidVersion';
let checking = false;
let lastCheck = 0;

async function check(text, manual = false) {
  const installed = Constants.expoConfig?.android?.versionCode;
  if (Platform.OS !== 'android' || !installed || Constants.executionEnvironment === 'storeClient' || checking) return;
  if (!manual && Date.now()-lastCheck < 3600000) return;
  checking = true;
  const controller = new AbortController();
  const timeout = setTimeout(()=>controller.abort(),8000);
  try {
    const result = await fetch(site + '/android-release.json', {signal:controller.signal, cache:'no-store'});
    if (!result.ok) throw new Error();
    const { versionCode, version } = await result.json();
    if (!Number.isInteger(versionCode) || !/^\d+\.\d+\.\d+$/.test(version)) throw new Error();
    lastCheck = Date.now();
    if (installed >= versionCode) {
      if (manual) Alert.alert(text('अ‍ॅप अद्ययावत आहे','Your app is up to date','ऐप अपडेट है'));
      return;
    }
    if (!manual && await SecureStore.getItemAsync(dismissed) === String(versionCode)) return;
    if (AppState.currentState !== 'active') return;
    Alert.alert('HariOm Kirana · '+version, text(
      'नवीन आवृत्ती उपलब्ध आहे. सध्याचे अ‍ॅप न काढता अधिकृत APK उघडून अपडेट करा.',
      'An update is available. Open the official APK and choose Update. Keep your existing app installed.',
      'नया संस्करण उपलब्ध है। मौजूदा ऐप हटाए बिना आधिकारिक APK खोलकर अपडेट करें।'), [
      {text:text('नंतर','Later','बाद में'),onPress:()=>SecureStore.setItemAsync(dismissed,String(versionCode)).catch(()=>{})},
      {text:text('अपडेट पहा','View update','अपडेट देखें'),onPress:()=>Linking.openURL(site+'/android-update').catch(()=>Alert.alert(site))},
    ]);
  } catch {
    if (manual) Alert.alert(text('अपडेट तपासता आले नाही','Could not check for updates','अपडेट की जाँच नहीं हो सकी'));
  } finally { checking=false;clearTimeout(timeout); }
}

export function AppUpdates() {
  const {text}=useLanguage();
  useEffect(()=>{
    if (Platform.OS !== 'android') return;
    check(text);
    const sub=AppState.addEventListener('change',state=>{if(state==='active')check(text);});
    return ()=>sub.remove();
  },[text]);
  return null;
}

export function UpdateButton() {
  const {text}=useLanguage();
  return Platform.OS==='android' && Constants.executionEnvironment!=='storeClient'
    ? <ActionButton secondary title={text('अपडेट तपासा','Check for updates','अपडेट जाँचें')+' · '+Constants.expoConfig?.version} onPress={()=>check(text,true)}/> : null;
}
