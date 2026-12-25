import {ScrollView} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useLocalSearchParams,useRouter} from 'expo-router';
import {Shopping} from '../src/Shopping';
import {useLanguage} from '../src/LanguageContext';
import {colors} from '../src/theme';

export default function ShoppingScreen(){
 const {order,pack}=useLocalSearchParams();
 const router=useRouter();
 const {language}=useLanguage();
 const cart=()=>router.replace('/(tabs)/cart');
 return <SafeAreaView style={{flex:1,backgroundColor:colors.canvas}}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:18,paddingBottom:64}}>
 <Shopping key={String(order)+':'+String(pack)} language={language} order={order} pack={pack} openCart={cart} onAdded={cart} back={()=>router.canGoBack()?router.back():router.replace('/(tabs)')}/>
 </ScrollView></SafeAreaView>;
}
