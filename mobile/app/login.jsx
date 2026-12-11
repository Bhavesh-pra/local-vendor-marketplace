import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ActionButton, common, Field, Notice, PageTitle } from '../src/components/UI';
import { api, getError, setSession } from '../src/api';
import { colors } from '../src/theme';

export default function Login() {
  const router=useRouter(); const [mode,setMode]=useState('login'); const [busy,setBusy]=useState(false);
  const [form,setForm]=useState({username:'',email:'',password:''}); const update=(key,value)=>setForm(old=>({...old,[key]:value}));
  const submit=async()=>{
    setBusy(true);
    try {
      if(mode==='register') await api.post('/register',{username:form.username,email:form.email,password:form.password});
      const {data}=await api.post('/login',{email:form.email,password:form.password});
      await setSession(data,form.email); router.replace('/(tabs)');
    } catch(error) { Alert.alert('प्रवेश करू शकलो नाही',getError(error)); }
    finally {setBusy(false);}
  };
  return <KeyboardAvoidingView style={common.screen} behavior={Platform.OS==='ios'?'padding':undefined}><ScrollView contentContainerStyle={[common.content,{flexGrow:1,justifyContent:'center'}]}>
    <View style={[common.card,{gap:18}]}>
      <View style={{width:42,height:8,backgroundColor:colors.paprika,borderRadius:4}}/>
      <PageTitle title="HariOm Kirana Store" subtitle={mode==='login'?'आपल्या जवळचा किराणा, घरपोच.':'नवीन खाते तयार करा.'}/>
      {mode==='register'&&<Field label="तुमचे नाव" value={form.username} onChangeText={v=>update('username',v)} autoCapitalize="words"/>}
      <Field label="ईमेल" value={form.email} onChangeText={v=>update('email',v)} keyboardType="email-address" autoCapitalize="none" autoComplete="email"/>
      <Field label="पासवर्ड" value={form.password} onChangeText={v=>update('password',v)} secureTextEntry autoComplete={mode==='login'?'current-password':'new-password'}/>
      {mode==='register'&&<Notice>खाते तयार झाल्यावर तुम्ही फोन क्रमांक आणि Kashele मधील पत्ता ऑर्डर करताना देऊ शकता.</Notice>}
      <ActionButton title={mode==='login'?'प्रवेश करा':'खाते तयार करा'} onPress={submit} loading={busy} disabled={!form.email||!form.password||(mode==='register'&&!form.username)}/>
      <Text onPress={()=>setMode(mode==='login'?'register':'login')} style={{textAlign:'center',color:colors.paprika,fontWeight:'700',padding:8}}>{mode==='login'?'नवीन ग्राहक? खाते तयार करा':'आधीच खाते आहे? प्रवेश करा'}</Text>
    </View>
  </ScrollView></KeyboardAvoidingView>;
}
