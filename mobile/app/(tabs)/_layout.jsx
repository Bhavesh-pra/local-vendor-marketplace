import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ShoppingCart } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../../src/theme';
import { useLanguage } from '../../src/LanguageContext';
import { FigmaIcon } from '../../src/components/FigmaIcon';

const tabs = {
  index: ['storefront_tab_shop','home-outline','घर'],
  categories: ['storefront_tab_categories','grid-outline','विभाग'],
  udhari: ['receipt-outline','receipt','उधारी'],
  orders: ['storefront_tab_orders','cube-outline','ऑर्डर'],
};
export default function TabLayout() {
  const {language}=useLanguage();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, 8);
  const labels={hi:['होम','श्रेणियाँ','कार्ट','उधार','ऑर्डर'],mr:['घर','विभाग','टोपली','उधारी','ऑर्डर'],en:['Home','Categories','Cart','Credit','Orders']};
  return <Tabs screenOptions={({route})=>({headerShown:false,tabBarActiveTintColor:colors.forest,tabBarInactiveTintColor:colors.muted,tabBarLabelStyle:{fontSize:11,fontWeight:'700'},tabBarStyle:route.name==='cart'?{display:'none'}:{height:60+bottomInset,paddingTop:7,paddingBottom:bottomInset,borderTopColor:colors.outline,backgroundColor:'#FFFFFF',elevation:0},tabBarIcon:({focused,color,size})=>{
    if (route.name === 'cart') return <ShoppingCart color={color} size={23} />;
    const iconName = tabs[route.name]?.[0];
    return iconName && iconName.startsWith('storefront_')
      ? <FigmaIcon name={iconName} style={{width:22,height:22}} />
      : <Ionicons name={focused ? (tabs[route.name]?.[1] || 'ellipse') : (tabs[route.name]?.[0] || 'ellipse')} size={size} color={color}/>;
  }})}>
    <Tabs.Screen name="index" options={{title:labels[language][0]}}/><Tabs.Screen name="categories" options={{title:labels[language][1]}}/>
    <Tabs.Screen name="cart" options={{title:labels[language][2]}}/><Tabs.Screen name="udhari" options={{title:labels[language][3]}}/><Tabs.Screen name="orders" options={{title:labels[language][4]}}/>
  </Tabs>;
}
