import {useState,useCallback} from 'react';
import {ScrollView,Text} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useRouter,useFocusEffect} from 'expo-router';
import {getSession} from '../src/api';
import {useLanguage} from '../src/LanguageContext';
import {Owner} from '../src/Owner';
export default function OwnerPage(){
 const {language}=useLanguage();
 const [user,setUser]=useState(null),router=useRouter();
 useFocusEffect(useCallback(()=>{let active=true;getSession().then(u=>{if(!active)return;if(u?.role==='admin')setUser(u);else router.replace('/(tabs)')});return()=>{active=false;setUser(null)}},[router]));
 return <SafeAreaView style={{flex:1}}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,paddingBottom:90}}>
 {user?<Owner care={()=>router.push('/care')} language={language} club={()=>router.push('/club')} key={user.userId} userId={user.userId} back={()=>router.replace('/(tabs)')} promos={()=>router.push('/campaigns')}/>:<Text>Checking owner access…</Text>}
 </ScrollView></SafeAreaView>;
}
