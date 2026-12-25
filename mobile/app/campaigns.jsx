import {ScrollView} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useRouter} from 'expo-router';
import {Campaigns} from '../src/Deals';
import {Button} from '../src/shoppingUI';
import {useLanguage} from '../src/LanguageContext';
export default function AdminOffers(){
 const {language,text}=useLanguage(),router=useRouter();
 return <SafeAreaView style={{flex:1}}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,paddingBottom:70,gap:12}}>
 <Button title={text('मागे','Back','वापस')} action={()=>router.back()}/><Campaigns language={language}/>
 </ScrollView></SafeAreaView>;
}
