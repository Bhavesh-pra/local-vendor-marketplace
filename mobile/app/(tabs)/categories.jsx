import { useCallback, useEffect, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { api, getError } from '../../src/api';
import { ProductTile } from '../../src/components/ProductTile';
import { common, Field, RetryState } from '../../src/components/UI';
import { categoryLabel, colors, space } from '../../src/theme';
import { useLanguage } from '../../src/LanguageContext';

export default function Categories(){
  const {language,toggle}=useLanguage();
  const params=useLocalSearchParams();const [categories,setCategories]=useState([]);const [selected,setSelected]=useState(params.category||'all');const [products,setProducts]=useState([]);const [query,setQuery]=useState('');const [loading,setLoading]=useState(true);const [refreshing,setRefreshing]=useState(false);const [loadError,setLoadError]=useState('');
  const load=useCallback(async()=>{setLoading(true);setLoadError('');try{const [cats,p]=await Promise.all([api.get('/store/categories'),api.get('/products/',{params:{storefront:'kirana',limit:50,category:selected==='all'?undefined:selected,q:query||undefined}})]);if(!Array.isArray(cats.data)||!Array.isArray(p.data?.items))throw new Error('Unexpected catalog response');setCategories(cats.data);setProducts(p.data.items);}catch(error){setLoadError(getError(error,'विभाग आणि वस्तू लोड झाल्या नाहीत.'));}finally{setLoading(false);setRefreshing(false);}},[selected,query]);
  useEffect(()=>{load();},[load]);
  return <ScrollView style={common.screen} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={()=>{setRefreshing(true);load();}}/>}>
    <View style={styles.titleRow}><View><Text style={styles.title}>{language==='mr'?'सर्व वस्तू':'Shop all items'}</Text><Text style={styles.en}>Categories & products</Text></View><Pressable accessibilityRole="button" onPress={toggle} style={styles.lang} accessibilityLabel="Change language"><Text style={styles.langText}>{language==='mr'?'EN':'मराठी'}</Text></Pressable></View>
    <Field placeholder="वस्तू शोधा · Search products" value={query} onChangeText={setQuery} returnKeyType="search"/>
    {loadError ? <RetryState title="विभाग लोड झाले नाहीत" message={loadError} onRetry={load} loading={loading}/> : <FlatList horizontal showsHorizontalScrollIndicator={false} data={[{category_id:'all',category_name:language==='mr'?'सर्व':'All'},...categories]} keyExtractor={item=>String(item.category_id)} contentContainerStyle={{gap:10}} renderItem={({item})=><Pressable accessibilityRole="button" onPress={()=>setSelected(String(item.category_id))} style={[styles.category,String(item.category_id)===String(selected)&&styles.categoryActive]}><View style={styles.categoryPhotoWrap}>{item.image_url?<Image source={{uri:item.image_url}} style={styles.categoryPhoto} resizeMode="cover"/>:<Ionicons name="basket-outline" size={25} color={colors.pine}/>}</View><Text style={styles.categoryName} numberOfLines={2}>{categoryLabel(item.category_name,language)}</Text></Pressable>}/>}
    <Text style={common.muted}>{loading?'लोड होत आहे…':`${products.length} वस्तू उपलब्ध`}</Text>
    {!loadError&&products.length?<View style={styles.grid}>{products.map(p=><ProductTile key={p.product_id} product={p}/>)}</View>:!loadError&&!loading?<View style={common.card}><Text style={common.sectionTitle}>इथे वस्तू नाहीत</Text><Text style={common.body}>दुसरा विभाग निवडा किंवा दुकानाला संपर्क करा.</Text></View>:null}
  </ScrollView>;
}
const styles=StyleSheet.create({content:{padding:space.base,paddingBottom:24,gap:14},titleRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},title:{fontFamily:'InstrumentSans_700Bold',fontSize:26,color:colors.ink},en:{fontFamily:'Alata_400Regular',fontSize:13,color:colors.muted,marginTop:2},lang:{minHeight:36,paddingHorizontal:10,justifyContent:'center',borderWidth:1,borderColor:colors.outline,borderRadius:8,backgroundColor:'#FFF'},langText:{fontFamily:'InstrumentSans_700Bold',fontSize:12,color:colors.pine},category:{width:104,borderWidth:1,borderColor:colors.outline,borderRadius:12,backgroundColor:'#FFFFFF',padding:7,gap:5},categoryActive:{borderColor:colors.paprika,backgroundColor:'#FFF0EE'},categoryPhotoWrap:{height:58,borderRadius:8,backgroundColor:colors.mint,alignItems:'center',justifyContent:'center',overflow:'hidden'},categoryPhoto:{width:'100%',height:'100%'},categoryName:{fontFamily:'InstrumentSans_700Bold',fontSize:12,color:colors.ink,textAlign:'center'},grid:{flexDirection:'row',flexWrap:'wrap',gap:10}});
