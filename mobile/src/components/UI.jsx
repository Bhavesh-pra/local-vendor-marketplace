import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, radius, space } from '../theme';
import { useLanguage } from '../LanguageContext';

export function PageTitle({ title, subtitle }) {
  const {language,toggle}=useLanguage();
  return <View style={styles.titleWrap}><View style={styles.titleRow}><Text style={styles.title}>{title}</Text><Pressable accessibilityRole="button" accessibilityLabel={'Language · मराठी · हिन्दी'} onPress={toggle} style={styles.language}><Text style={styles.languageText}>{{en:'EN ▾',mr:'मराठी ▾',hi:'हिन्दी ▾'}[language]}</Text></Pressable></View>{subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}</View>;
}
export function ActionButton({ title, onPress, disabled, secondary, loading, style }) {
  return <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled || loading} style={({pressed})=>[styles.button,secondary&&styles.secondary,pressed&&styles.pressed,(disabled||loading)&&styles.disabled,style]}>
    {loading?<ActivityIndicator color={secondary?colors.forest:'#FFFFFF'} />:<Text style={[styles.buttonText,secondary&&styles.secondaryText]}>{title}</Text>}
  </Pressable>;
}
export function Field({ label, ...props }) {
  return <View style={styles.fieldWrap}>{label?<Text style={styles.label}>{label}</Text>:null}<TextInput placeholderTextColor={colors.muted} {...props} style={[styles.input,props.style]} /></View>;
}
export function Notice({ children, error }) {
  return <View style={[styles.notice,error&&styles.noticeError]}><Text style={styles.noticeText}>{children}</Text></View>;
}
export const common = StyleSheet.create({
  screen: { flex:1, backgroundColor:colors.canvas },
  content: { padding:space.base, paddingBottom:100, gap:space.base },
  row: { flexDirection:'row', alignItems:'center', justifyContent:'space-between', gap:space.sm },
  card: { backgroundColor:colors.surface, borderWidth:1, borderColor:colors.outline, borderRadius:radius.card, padding:space.base, shadowColor:'#173F35', shadowOffset:{width:0,height:2}, shadowOpacity:0.05, shadowRadius:6, elevation:1 },
  sectionTitle:{ color:colors.ink, fontSize:18, fontWeight:'700' },
  body:{ color:colors.ink, fontSize:15, lineHeight:21 },
  muted:{ color:colors.muted, fontSize:13 },
});

export function RetryState({ title, message, onRetry, retryLabel, loading = false }) {
  const {text}=useLanguage();
  return <View style={[common.card, styles.retryState]}>
    <Text style={common.sectionTitle}>{title}</Text>
    <Text style={common.body}>{message}</Text>
    <ActionButton title={retryLabel || text('पुन्हा प्रयत्न करा','Retry')} onPress={onRetry} secondary loading={loading} />
  </View>;
}
const styles=StyleSheet.create({
  titleWrap:{gap:5,marginBottom:4},titleRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},title:{flexShrink:1,fontFamily:'InstrumentSans_700Bold',fontSize:27,color:colors.ink,letterSpacing:-0.5},subtitle:{flexShrink:1,fontFamily:'Alata_400Regular',fontSize:14,color:colors.muted,lineHeight:20},language:{minHeight:44,paddingHorizontal:12,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:colors.outline,borderRadius:10,backgroundColor:colors.mint},languageText:{fontFamily:'InstrumentSans_700Bold',fontSize:12,color:colors.forest},
  button:{minHeight:48,paddingHorizontal:18,backgroundColor:colors.forest,borderRadius:radius.control,alignItems:'center',justifyContent:'center'},secondary:{backgroundColor:colors.mint,borderColor:colors.outline,borderWidth:1},buttonText:{fontFamily:'InstrumentSans_700Bold',color:'#FFFFFF',fontSize:15},secondaryText:{color:colors.forest},pressed:{opacity:0.88,transform:[{scale:0.98}]},disabled:{opacity:0.55},
  fieldWrap:{gap:6},label:{fontFamily:'Alata_400Regular',fontSize:13,color:colors.ink},input:{fontFamily:'Alata_400Regular',minHeight:48,borderWidth:1,borderColor:colors.outline,borderRadius:radius.control,backgroundColor:colors.surface,paddingHorizontal:12,color:colors.ink,fontSize:16},
  notice:{backgroundColor:colors.mint,borderWidth:1,borderColor:'#CBE4B8',borderRadius:radius.control,padding:12},noticeError:{backgroundColor:'#FEE2E2',borderColor:'#FECACA'},noticeText:{color:colors.ink,fontSize:14,lineHeight:20},
  retryState:{gap:10,alignItems:'stretch'},
});
