import { useCallback, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, clearSession, getError, getSession } from '../src/api';
import { ActionButton, common, Field, PageTitle, RetryState } from '../src/components/UI';
import { PhoneSignIn } from '../src/components/PhoneSignIn';
import { useLanguage } from '../src/LanguageContext';

const fields=[['phone','फोन','Phone'],['address_line_1','पत्ता','Address'],['address_line_2','पत्त्याची दुसरी ओळ','Address line 2'],['city','गाव / शहर','Village or city'],['state','राज्य','State'],['postal_code','पिन कोड','Postal code']];
export default function Profile(){
  const router=useRouter();const {text}=useLanguage();
  const [form,setForm]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const load=useCallback(async()=>{try{if(!await getSession()){router.replace('/login');return}setForm((await api.get('/me/profile')).data);setError('')}catch(err){setError(getError(err))}},[router]);
  useFocusEffect(useCallback(()=>{load()},[load]));
  const save=async()=>{setBusy(true);try{setForm((await api.put('/me/profile',form)).data);Alert.alert(text('जतन झाले','Saved'))}catch(err){Alert.alert(text('जतन झाले नाही','Could not save'),getError(err))}finally{setBusy(false)}};
  return <SafeAreaView style={common.screen}><ScrollView contentContainerStyle={common.content}>
    <ActionButton secondary title={text('मागे','Back')} onPress={()=>router.back()}/>
    <PageTitle title={text('माझे खाते','My account')}/>
    {error?<RetryState message={error} onRetry={load}/>:form?<View style={[common.card,{gap:12}]}>
      <Field label={text('नाव','Name')} value={form.username} editable={false}/>
      <Field label={text('ईमेल','Email')} value={form.email} editable={false}/>
      {form.role === 'customer' && <PhoneSignIn linking/>}
      {fields.map(([key,mr,en])=><Field key={key} label={text(mr,en)} value={form[key]||''} onChangeText={v=>setForm({...form,[key]:v})} maxLength={key==='postal_code'?12:160}/>)}
      <ActionButton title={text('पत्ता जतन करा','Save address')} loading={busy} onPress={save}/>
      <ActionButton secondary title={text('बाहेर पडा','Sign out')} onPress={async()=>{await clearSession();router.replace('/(tabs)')}}/>
    </View>:null}
  </ScrollView></SafeAreaView>;
}
