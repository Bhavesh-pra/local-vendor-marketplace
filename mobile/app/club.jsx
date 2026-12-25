import {ScrollView} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useRouter} from 'expo-router';
import {Club} from '../src/Club';
import {useLanguage} from '../src/LanguageContext';
export default function Member(){
 const {language}=useLanguage(),router=useRouter();
 return <SafeAreaView style={{flex:1}}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,paddingBottom:72}}>
 <Club language={language} back={()=>router.canGoBack()?router.back():router.replace('/(tabs)')} lists={()=>router.push('/shopping')} cart={()=>router.replace('/(tabs)/cart')} promos={()=>router.push('/campaigns')}/>
 </ScrollView></SafeAreaView>
}
