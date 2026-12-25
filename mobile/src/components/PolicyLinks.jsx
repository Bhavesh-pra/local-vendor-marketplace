import { View, Text, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { pages } from '../policies.json';
import { useLanguage } from '../LanguageContext';
import { colors } from '../theme';

export function PolicyLinks() {
  const router = useRouter();
  const { language } = useLanguage();
  return <View style={{flexDirection:'row', flexWrap:'wrap', columnGap:16}}>
    {Object.entries(pages).map(([slug,copy]) =>
      <Pressable key={slug} accessibilityRole="link" onPress={()=>router.push({pathname:'/policy',params:{slug}})}>
        <Text style={{paddingVertical:11,color:colors.forest,textDecorationLine:'underline'}}>{copy[language][0]}</Text>
      </Pressable>)}
  </View>;
}
