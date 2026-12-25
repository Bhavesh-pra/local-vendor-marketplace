import { PolicyLinks } from '../src/components/PolicyLinks';
import { useLanguage } from '../src/LanguageContext';
import { useState } from 'react';
import { Alert, Image, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ActionButton, common, Field, Notice, PageTitle } from '../src/components/UI';
import { BotanicalBackdrop } from '../src/components/BotanicalBackdrop';
import { api, getError, setSession } from '../src/api';
import { GoogleSignIn } from '../src/components/GoogleSignIn';
import { PhoneSignIn } from '../src/components/PhoneSignIn';
import { colors } from '../src/theme';

export default function Login() {
  const {text}=useLanguage();
  const router=useRouter(); const [mode,setMode]=useState('login'); const [busy,setBusy]=useState(false);
  const [form,setForm]=useState({username:'',email:'',password:''}); const update=(key,value)=>setForm(old=>({...old,[key]:value}));
  const [verification,setVerification]=useState(null);
  const confirmTitle=text('Google खाते जोडून प्रवेश करा','Link Google and sign in','Google जोड़कर साइन इन करें');
  function changeVerification(step) {
    setVerification(step);
    setMode('login');
    setForm({username:'',email:step?.email || '',password:''});
    router.setParams({google:undefined});
  }
  const submit=async()=>{
    setBusy(true);
    try {
      if(mode==='register') await api.post('/register',{username:form.username,email:form.email,password:form.password});
      const {data}=await api.post('/login',{email:form.email,password:form.password,googleLink:verification?.googleLink});
      await setSession(data,form.email); router.replace('/(tabs)');
    } catch(error) { Alert.alert(text("प्रवेश करू शकलो नाही", "Unable to sign in"),getError(error)); }
    finally {setBusy(false);}
  };
  return <KeyboardAvoidingView style={common.screen} behavior={Platform.OS==='ios'?'padding':undefined}><BotanicalBackdrop /><ScrollView contentContainerStyle={[common.content,{flexGrow:1,justifyContent:'center'}]}>
    <View style={[common.card,{gap:18}]}>
      <View style={{alignSelf:'center',width:104,height:144,overflow:'hidden',borderRadius:14}}>
        <Image source={require('../assets/hariom-logo.png')} style={{width:216,height:216,left:-56,top:-58}} />
      </View>
      <ActionButton secondary title={text("दुकान पाहा", "Browse as guest")} onPress={()=>router.replace('/(tabs)')}/>
      <PageTitle title="HariOm Kirana Store" subtitle={mode!=='register'?text("आपल्या जवळचा किराणा, घरपोच.", "Your local groceries, delivered."):text("नवीन खाते तयार करा.", "Create a new account.")}/>
      {verification ? <View style={{gap:8}}>
        <Notice>{text('नेहमीच्या पद्धतीने तुमच्या हरिओम खात्याची एकदा खात्री करा. पुढच्या वेळी फक्त Google निवडा.',
          'Confirm your HariOm account once using your usual sign-in method. Next time, just choose Google.',
          'अपने सामान्य तरीके से एक बार हरिओम खाते की पुष्टि करें। अगली बार बस Google चुनें।')}</Notice>
        <Text style={common.body}>{verification.email}</Text>
        <ActionButton secondary title={text('जोडणे रद्द करा','Cancel linking','जोड़ना रद्द करें')}
          onPress={()=>changeVerification(null)} disabled={busy}/>
      </View> : <GoogleSignIn disabled={busy} onVerify={changeVerification}/>}
      {(!verification || verification.phoneAvailable) && <ActionButton secondary title={mode==='otp'?text("ईमेल", "Use email and password"):text("मोबाइल OTP", "Sign in by phone")} disabled={busy} onPress={()=>setMode(mode==='otp'?'login':'otp')}/>}
      {mode==='otp'?<PhoneSignIn googleLink={verification?.googleLink} onSession={async data=>{await setSession(data,data.email);router.replace('/(tabs)');}}/>:<>
      {mode==='register'&&<Field label={text("तुमचे नाव", "Your name")} value={form.username} onChangeText={v=>update('username',v)} autoCapitalize="words"/>}
      {!verification && <Field label={text("ईमेल", "Email")} value={form.email} onChangeText={v=>update('email',v)} keyboardType="email-address" autoCapitalize="none" autoComplete="email"/>}
      <Field label={text("पासवर्ड", "Password")} value={form.password} onChangeText={v=>update('password',v)} secureTextEntry autoComplete={mode==='login'?'current-password':'new-password'}/>
      {mode==='register'&&<Notice>{text("खाते तयार झाल्यावर तुम्ही फोन क्रमांक आणि Kashele मधील पत्ता ऑर्डर करताना देऊ शकता.", "After registration, enter your phone and Kashele address at checkout.")}</Notice>}
      <ActionButton title={verification?confirmTitle:mode==='login'?text("प्रवेश करा", "Sign in"):text("खाते तयार करा", "Create account")} onPress={submit} loading={busy} disabled={!form.email||!form.password||(mode==='register'&&!form.username)}/>
      {!verification && <Text onPress={()=>setMode(mode==='login'?'register':'login')} style={{textAlign:'center',color:colors.forest,fontWeight:'700',padding:8}}>{mode==='login'?text("नवीन ग्राहक? खाते तयार करा", "New customer? Create an account"):text("आधीच खाते आहे? प्रवेश करा", "Already registered? Sign in")}</Text>}</>}
      <PolicyLinks/>
    </View>
  </ScrollView></KeyboardAvoidingView>;
}
