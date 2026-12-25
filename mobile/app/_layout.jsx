import { AppUpdates } from '../src/components/AppUpdates';
import { useEffect, useState } from 'react';
import { Stack, usePathname, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ActivityIndicator, Platform, View } from 'react-native';
import { getSession } from '../src/api';
import { colors } from '../src/theme';
import { LanguageProvider } from '../src/LanguageContext';
import { subscribeSession } from '../src/sessionEvents';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { api } from '../src/api';
import { useFonts } from 'expo-font';
import { InstrumentSans_400Regular, InstrumentSans_700Bold } from '@expo-google-fonts/instrument-sans';
import { Alata_400Regular } from '@expo-google-fonts/alata';
import { SplineSansMono_400Regular } from '@expo-google-fonts/spline-sans-mono';

export default function RootLayout() {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [fontsLoaded]=useFonts({InstrumentSans_400Regular,InstrumentSans_700Bold,Alata_400Regular,SplineSansMono_400Regular});
  useEffect(() => {
    const unsubscribe=subscribeSession((user)=>setSignedIn(!!user));
    getSession().then((user) => setSignedIn(!!user)).finally(() => setReady(true));
    return unsubscribe;
  }, []);
  useEffect(()=>{
    if(!signedIn||!Device.isDevice)return;
    (async()=>{try{
      let {status}=await Notifications.getPermissionsAsync();
      if(status!=='granted'){({status}=await Notifications.requestPermissionsAsync());}
      if(status!=='granted')return;
      const projectId=Constants.expoConfig?.extra?.eas?.projectId;
      if(!projectId)return;
      const token=(await Notifications.getExpoPushTokenAsync({projectId})).data;
      await api.put('/push-tokens/me',{expo_push_token:token,device_name:Device.modelName||Platform.OS});
    }catch(error){console.warn('Could not register push token:',error?.message);}})();
  },[signedIn]);
  useEffect(() => {
    if (!ready) return;
    const isLogin = pathname === '/login';
    if (!signedIn && ['/orders','/udhari','/shopping','/campaigns','/owner','/club','/care'].includes(pathname)) router.replace('/login');
    else if (signedIn && isLogin) router.replace('/(tabs)');
  }, [ready, signedIn, pathname]);
  if (!ready||!fontsLoaded) return <View style={{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:colors.canvas}}><ActivityIndicator color={colors.forest}/></View>;
  return <SafeAreaProvider><StatusBar style="dark" backgroundColor={colors.canvas} translucent={false} /><LanguageProvider><AppUpdates/><Stack screenOptions={{headerShown:false,contentStyle:{backgroundColor:colors.canvas}}}/></LanguageProvider></SafeAreaProvider>;
}
