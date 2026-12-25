import { Linking, ScrollView, Text, Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionButton, common, PageTitle } from '../src/components/UI';
import { PolicyLinks } from '../src/components/PolicyLinks';
import { useLanguage } from '../src/LanguageContext';
import { pages, phone, email } from '../src/policies.json';

export default function Policy() {
  const router = useRouter();
  const { language, text } = useLanguage();
  const { slug } = useLocalSearchParams();
  const [title,...lines] = (Object.prototype.hasOwnProperty.call(pages,slug) ? pages[slug] : pages['contact-us'])[language];
  const open = url => Linking.openURL(url).catch(()=>Alert.alert(phone,email));
  return <SafeAreaView style={common.screen}><ScrollView contentContainerStyle={common.content}>
    <ActionButton secondary title={text('मागे','Back')} onPress={()=>router.canGoBack()?router.back():router.replace('/(tabs)')}/>
    <PageTitle title={title}/>
    {lines.map((line,i)=><Text selectable key={i} style={i%2 ? [common.body,{lineHeight:25}] : common.sectionTitle}>{line}</Text>)}
    <ActionButton title="+91 72761 86976" onPress={()=>open('tel:'+phone)}/>
    <ActionButton secondary title={email} onPress={()=>open('mailto:'+email+(slug==='account-deletion'?'?subject=HariOm%20account%20deletion%20request':''))}/>
    <PolicyLinks/>
  </ScrollView></SafeAreaView>;
}
