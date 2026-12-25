import {Pressable,View,Text,TextInput} from 'react-native';
import {colors} from './theme';
export {api} from './api';
export function Box({row,card,children}) {
 return <View style={[{gap:12},row&&{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:8},card&&{backgroundColor:'white',borderRadius:18,padding:16,borderColor:'#dde6dd',borderWidth:1}]}>{children}</View>;
}
export function Label({heading,strong,warn,children}) {
 return <Text accessibilityRole={heading?'header':undefined} style={{color:warn?'#994012':colors.forest,fontWeight:heading||strong?'700':'500',fontSize:heading?27:strong?18:15,flexShrink:1}}>{children}</Text>;
}
export function Field({value,change,placeholder,maxLength=40}) {
 return <TextInput style={{backgroundColor:'white',padding:12,borderRadius:12,minWidth:180,flexGrow:1,color:colors.forest}} accessibilityLabel={placeholder} placeholderTextColor="#55685f" maxLength={maxLength} value={value} placeholder={placeholder} onChangeText={change}/>;
}
export function Button({title,action,active,disabled,label}) {
 return <Pressable accessibilityRole="button" accessibilityLabel={label||title} accessibilityState={{disabled:!!disabled,selected:!!active}} disabled={disabled} onPress={action} style={({pressed})=>({flexShrink:1,minHeight:44,justifyContent:'center',backgroundColor:active?colors.forest:'#e5efe2',paddingHorizontal:14,paddingVertical:9,borderRadius:14,opacity:disabled?.55:pressed?.75:1})}><Text style={{fontSize:15,fontWeight:'700',color:active?'white':colors.forest}}>{title}</Text></Pressable>;
}
