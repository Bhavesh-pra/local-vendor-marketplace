import { UpdateButton } from '../src/components/AppUpdates';
import { PolicyLinks } from '../src/components/PolicyLinks';
import { useCallback, useState } from 'react';
import { Alert, ScrollView, View, Text } from 'react-native';
import { useFocusEffect, useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, clearSession, getError, getSession } from '../src/api';
import { ActionButton, common, Field, PageTitle, RetryState } from '../src/components/UI';
import { GoogleSignIn } from '../src/components/GoogleSignIn';
import { PhoneSignIn } from '../src/components/PhoneSignIn';
import { useLanguage } from '../src/LanguageContext';

const fields=[['phone','फोन','Phone'],['address_line_1','पत्ता','Address'],['address_line_2','पत्त्याची दुसरी ओळ','Address line 2'],['city','गाव / शहर','Village or city'],['state','राज्य','State'],['postal_code','पिन कोड','Postal code']];
export default function Profile(){
  const router=useRouter();const {text}=useLanguage();
  const [editAddress,setEditAddress]=useState(false);
  const {google}=useLocalSearchParams();
  const [security,setSecurity]=useState(Boolean(google));
  const [form,setForm]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const load=useCallback(async()=>{try{if(!await getSession()){router.replace('/login');return}setForm((await api.get('/me/profile')).data);setError('')}catch(err){setError(getError(err))}},[router]);
  useFocusEffect(useCallback(()=>{load()},[load]));
  const save=async()=>{setBusy(true);try{setForm((await api.put('/me/profile',form)).data);setEditAddress(false);Alert.alert(text('जतन झाले','Saved'))}catch(err){Alert.alert(text('जतन झाले नाही','Could not save'),getError(err))}finally{setBusy(false)}};
  return <SafeAreaView style={common.screen}><ScrollView contentContainerStyle={common.content}>
    <ActionButton secondary title={text('मागे','Back')} onPress={()=>router.canGoBack()?router.back():router.replace('/(tabs)')}/>
    <PageTitle title={text('माझे खाते','My account')}/>
    {error?<RetryState message={error} onRetry={load}/>:form?<View style={[common.card,{gap:12}]}>
      <View style={{gap:8,backgroundColor:"#e6f4ed",padding:14,borderRadius:14}}>
        <Text style={common.sectionTitle}>{form.username}</Text><Text selectable style={common.body}>{form.email}</Text>
        <ActionButton secondary title={text('माझ्या ऑर्डर','My orders')} onPress={()=>router.push('/(tabs)/orders')}/>
        <ActionButton secondary title={text('माझी उधारी','My credit')} onPress={()=>router.push('/(tabs)/udhari')}/>
      </View>
      <ActionButton secondary title={text('प्रवेश आणि सुरक्षा','Sign-in and security','साइन इन और सुरक्षा')+(security?' −':' +')} onPress={()=>setSecurity(!security)}/>
      {(security || !!google) && form.role === 'customer' && <><GoogleSignIn linking/><PhoneSignIn linking/></>}
      <Text style={common.sectionTitle}>{text('संपर्क आणि पत्ता','Contact and address','संपर्क और पता')}</Text>
      {!editAddress && <Text selectable style={common.body}>{fields.map(([key])=>form[key]).filter(Boolean).join(' · ') || text('पत्ता जोडा','Add your address','अपना पता जोड़ें')}</Text>}
      <ActionButton secondary title={editAddress?text('रद्द करा','Cancel','रद्द करें'):text('पत्ता बदला','Edit address','पता बदलें')} disabled={busy} onPress={()=>{if(editAddress)load();setEditAddress(!editAddress)}}/>
      {editAddress && <>
      {fields.map(([key,mr,en])=><Field key={key} label={text(mr,en)} value={form[key]||''} onChangeText={v=>setForm({...form,[key]:v})} maxLength={key==='postal_code'?12:160}/>)}
      <ActionButton title={text('पत्ता जतन करा','Save address')} loading={busy} onPress={save}/></>}
      <ActionButton secondary title={text('बाहेर पडा','Sign out')} onPress={async()=>{await clearSession();router.replace('/(tabs)')}}/>
    </View>:null}
    <UpdateButton/>
    <PolicyLinks/>
  </ScrollView></SafeAreaView>;
}
