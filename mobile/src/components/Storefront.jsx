import { basket, updateBasket } from '../basket';
import { useRef, useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Image, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { DealShelf } from '../Deals';
import { StoreHighlights } from './StoreHighlights';
import { PolicyLinks } from './PolicyLinks';
import { resolveMediaUrl } from '../mediaUrl.mjs';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { api, getError, getSession } from '../api';
import { BotanicalBackdrop } from './BotanicalBackdrop';
import { FigmaIcon } from './FigmaIcon';
import { ProductTile } from './ProductTile';
import { CartButton } from './CartButton';
import { RetryState } from './UI';
import { categoryLabel, colors } from '../theme';
import { useLanguage } from '../LanguageContext';

const SORTS = [
  ['relevance', 'Relevance', 'योग्य वस्तू'],
  ['price_asc', 'Price low', 'कमी किंमत'],
  ['price_desc', 'Price high', 'जास्त किंमत'],
  ['rating_desc', 'Top rated', 'चांगले रेटिंग'],
];
const money = value => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

function toggleItem(list, value) {
  const next = new Set(list.split(',').filter(Boolean));
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return [...next].join(',');
}

export function Storefront({ mode='home', initialQuery='', initialCategory='all' }) {
  const requestId = useRef(0);
  const focused = useRef(false);
  useFocusEffect(useCallback(()=>{focused.current=true;return ()=>{focused.current=false;};},[]));
  const results = mode === 'search';
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { language, toggle, text } = useLanguage();
  const [products, setProducts] = useState([]);
  const [productCount, setProductCount] = useState(0);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [cartItems, setCartItems] = useState([]);
  const [cartId, setCartId] = useState(null);
  const [user, setUser] = useState(null);
  const [query, setQuery] = useState(initialQuery);
  const [appliedQuery, setAppliedQuery] = useState(initialQuery);
  const [categoryId, setCategoryId] = useState(initialCategory);
  const [inStock, setInStock] = useState(false);
  const [rating, setRating] = useState(false);
  const [sortIndex, setSortIndex] = useState(0);
  const [brand, setBrand] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftBrand, setDraftBrand] = useState('');
  const [draftMin, setDraftMin] = useState('');
  const [draftMax, setDraftMax] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [listening, setListening] = useState(false);
  const [productsError, setProductsError] = useState('');
  const [categoriesError, setCategoriesError] = useState('');
  const [categoriesLoading, setCategoriesLoading] = useState(true);

  const sort = SORTS[sortIndex][0];
  const cartQuantity = useMemo(() => cartItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0), [cartItems]);
  const cartTotal = useMemo(() => cartItems.reduce((sum, item) => sum + Number(item.unit_price || 0) * Number(item.quantity || 0), 0), [cartItems]);
  const visibleCategories = categories;
  const filtered = Boolean(categoryId !== 'all' || brand || inStock || rating || minPrice || maxPrice || sortIndex);
  const reset = () => {
    setCategoryId('all'); setBrand(''); setInStock(false); setRating(false);
    setMinPrice(''); setMaxPrice(''); setSortIndex(0); setFilterOpen(false);
  };

  const loadCategories = useCallback(async () => {
    setCategoriesLoading(true);
    setCategoriesError('');
    try {
      const [{ data }, session] = await Promise.all([api.get('/store/categories'), getSession()]);
      setCategories(Array.isArray(data) ? data : []);
      setUser(session);
    } catch (error) {
      setCategoriesError(getError(error, text('विभाग लोड झाले नाहीत.', 'Could not load categories.')));
    } finally {
      setCategoriesLoading(false);
    }
  }, [text]);

  const loadProducts = useCallback(async ({ search = appliedQuery, selected = categoryId, stockOnly = inStock, min = minPrice, max = maxPrice, selectedBrand = brand, minRating = rating, order = sort } = {}) => {
    const id = ++requestId.current;
    setLoading(true);
    setProductsError('');
    try {
      const params = {
        storefront: 'kirana', limit: 50, sort: order,
        q: search || undefined,
        category: selected === 'all' ? undefined : selected,
        stock: stockOnly ? '1' : undefined,
        rating: minRating ? '4.5' : undefined,
        brand: selectedBrand || undefined,
        minPrice: min || undefined,
        maxPrice: max || undefined,
      };
      const { data } = await api.get('/products/', { params });
      if (id !== requestId.current) return;
      setProducts(Array.isArray(data.items) ? data.items : []);
      setProductCount(Number(data.total_count || 0));
      setBrands(Array.isArray(data.facets?.brands) ? data.facets.brands : []);
    } catch (error) {
      if (id !== requestId.current) return;
      setProductsError(getError(error, text('वस्तू लोड झाल्या नाहीत.', 'Could not load products.')));
    } finally {
      if (id === requestId.current) { setLoading(false); setRefreshing(false); }
    }
  }, [appliedQuery, categoryId, inStock, minPrice, maxPrice, brand, rating, sort, text]);

  const loadCart = useCallback(async () => {
    try {
      const session = await getSession();
      setUser(session);
      if (!session) {
        setCartId(null);
        setCartItems(await basket());
        return;
      }
      const { data: carts } = await api.get('/carts/');
      const active = Array.isArray(carts) ? carts.find(item => item.status === 'active') : null;
      setCartId(active?.cart_id || null);
      if (!active) { setCartItems([]); return; }
      const { data } = await api.get('/cart-items', { params: { cart_id: active.cart_id } });
      setCartItems(Array.isArray(data) ? data : []);
    } catch {
      setCartItems([]);
    }
  }, []);

  useEffect(() => { loadCategories(); }, [loadCategories]);
  useEffect(() => { loadProducts(); }, [loadProducts]);
  useFocusEffect(useCallback(() => { loadCart(); }, [loadCart]));

  const search = useCallback((value = query) => {
    const term = value.trim();
    if (!results && term) {
      router.push({pathname:'/search',params:{q:term}});
      setQuery('');
      return;
    }
    setAppliedQuery(term);
    if (results && !term) router.canGoBack() ? router.back() : router.replace('/(tabs)');
  }, [query,results,router]);
  useSpeechRecognitionEvent('error',()=>setListening(false));
  useSpeechRecognitionEvent('result', event => {
    const spoken = event.results?.[0]?.transcript?.trim();
    if (spoken && focused.current) { setQuery(spoken); search(spoken); }
  });
  useSpeechRecognitionEvent('end', () => setListening(false));

  const startVoiceSearch = async () => {
    try {
      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!permission.granted) { Alert.alert(text('मायक्रोफोनची परवानगी द्या', 'Microphone permission needed'), text('आवाजाने शोधण्यासाठी मायक्रोफोनची परवानगी द्या.', 'Allow microphone access to search by voice.')); return; }
      setListening(true);
      ExpoSpeechRecognitionModule.start({ lang: language+'-IN', interimResults: false, continuous: false });
    } catch {
      setListening(false);
      Alert.alert(text('आवाज शोध उपलब्ध नाही', 'Voice search unavailable'), text('टाइप करून शोधा.', 'You can type your search instead.'));
    }
  };

  const changeQuantity = async (product, cartItem, quantity) => {
    try {
      if (!product.variant_id) throw new Error(text('या वस्तूचा प्रकार उपलब्ध नाही.', 'This item is not available to add.'));
      if (!await getSession()) {
        await updateBasket(product.product_id,product.variant_id,quantity,product.available_stock ?? product.total_stock);
        await loadCart();
        return;
      }
      let activeCartId = cartId;
      if (!activeCartId) {
        const { data } = await api.post('/carts/');
        activeCartId = data.cart_id;
        setCartId(activeCartId);
      }
      if (quantity <= 0 && cartItem?.cart_item_id) await api.delete(`/cart-items/${cartItem.cart_item_id}`);
      else if (cartItem?.cart_item_id) await api.put(`/cart-items/${cartItem.cart_item_id}`, { quantity });
      else await api.post('/cart-items/', { cart_id: activeCartId, product_id: product.product_id, variant_id: product.variant_id, quantity });
      await loadCart();
    } catch (error) {
      Alert.alert(text('टोपली बदलता आली नाही', 'Could not update basket'), getError(error));
    }
  };

  const openFilters = () => { setDraftBrand(brand); setDraftMin(minPrice); setDraftMax(maxPrice); setFilterOpen(true); };
  const applyFilters = () => {
    const validMin = draftMin.trim() && Number.isFinite(Number(draftMin)) && Number(draftMin) >= 0;
    const validMax = draftMax.trim() && Number.isFinite(Number(draftMax)) && Number(draftMax) >= 0;
    if ((draftMin && !validMin) || (draftMax && !validMax) || (validMin && validMax && Number(draftMin) > Number(draftMax))) {
      Alert.alert(text('किंमत तपासा', 'Check the price range'), text('किमान आणि कमाल किंमत योग्य लिहा.', 'Enter a valid minimum and maximum price.'));
      return;
    }
    setBrand(draftBrand); setMinPrice(draftMin.trim()); setMaxPrice(draftMax.trim()); setFilterOpen(false);
  };

  return <View style={styles.screen}>
    <BotanicalBackdrop />
    <View style={[styles.topChrome, { paddingTop: Math.max(insets.top, 8) }]}>
      <View style={styles.header}>
        {results && <Pressable hitSlop={10} accessibilityLabel={text('मागे','Back')} onPress={()=>router.canGoBack()?router.back():router.replace('/(tabs)')}><Feather name="arrow-left" size={22} color={colors.forest}/></Pressable>}
        <View style={[styles.storeMark, {overflow: 'hidden'}]}>
          <Image source={require('../../assets/hariom-basket.png')} style={{width: 38, height: 38}} />
        </View>
        <View style={styles.storeInfo}>
          <Text style={styles.brand} numberOfLines={2} adjustsFontSizeToFit>HariOm Kirana Store</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}><FigmaIcon name="storefront_location" style={styles.locationIcon} /><Text style={styles.location}>{text('कशेळे · Kashele', 'Kashele')}</Text></View>
        </View>
        <CartButton quantity={cartQuantity} />
        <Pressable accessibilityRole="button" accessibilityLabel={text('खाते उघडा', 'Open account')} onPress={() => router.push(user ? '/profile' : '/login')} style={[styles.accountPill, {width: 38, height: 38, paddingHorizontal: 0}]} hitSlop={3}>
          <FigmaIcon name="storefront_user" style={{width: 20, height: 20}} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={'Language · मराठी · हिन्दी'} onPress={toggle} style={styles.languageButton}><Text style={styles.languageText}>{{en:'EN ▾',mr:'मराठी ▾',hi:'हिन्दी ▾'}[language]}</Text></Pressable>
      </View>

      <View style={styles.searchBar}>
        <FigmaIcon name="storefront_search" style={styles.searchIcon} />
        <TextInput accessibilityLabel={text('किराणा शोधा', 'Search groceries')} placeholder={text('तांदूळ, डाळ, तेल शोधा…', 'Search rice, dal, oil…')} placeholderTextColor={colors.muted} value={query} onChangeText={setQuery} onSubmitEditing={() => search()} returnKeyType="search" style={styles.searchInput} />
        {query.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel={text('शोध पुसा', 'Clear search')} onPress={() => { setQuery(''); search(''); }} hitSlop={8}><Feather name="x-circle" size={18} color={colors.muted} /></Pressable>}
        <Pressable accessibilityRole="button" accessibilityLabel={text('आवाजाने शोधा', 'Voice search')} onPress={startVoiceSearch} style={styles.micButton} hitSlop={5}><Feather name="mic" size={19} color={colors.forest} /></Pressable>
      </View>
      {listening && <Text style={styles.listening}>{text('ऐकत आहे… बोला आणि शोधा', 'Listening… speak to search')}</Text>}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterStrip}>
        {filtered && <Pressable accessibilityRole="button" onPress={reset} style={styles.filterChip}><Text style={styles.filterText}>{text('सर्व फिल्टर काढा','Clear filters','सभी फ़िल्टर हटाएँ')} ×</Text></Pressable>}
        <Pressable accessibilityRole="button" onPress={openFilters} style={[styles.filterChip, (brand || minPrice || maxPrice) && styles.activeFilter]}>
          <FigmaIcon name="storefront_filters" style={styles.filterIcon} />
          <Text style={[styles.filterText, (brand || minPrice || maxPrice) && styles.activeFilterText]}>{text('ब्रँड आणि किंमत', 'Brand & Price')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityState={{ checked: inStock }} onPress={() => setInStock(value => !value)} style={[styles.filterChip, inStock && styles.activeFilter]}>
          <Text style={[styles.filterText, inStock && styles.activeFilterText]}>{text('उपलब्ध वस्तू', 'In Stock Only')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityState={{ checked: rating }} onPress={() => setRating(value => !value)} style={[styles.filterChip, rating && styles.activeFilter]}>
          <Text style={[styles.filterText, rating && styles.activeFilterText]}>{text('रेटिंग ४.५+', 'Rated 4.5+')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => setSortIndex(value => (value + 1) % SORTS.length)} style={styles.filterChip}>
          <Text style={styles.filterText}>{text('क्रम', 'Sort')}: {text(SORTS[sortIndex][2],SORTS[sortIndex][1])}</Text>
        </Pressable>
      </ScrollView>
    </View>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadProducts(); loadCategories(); }} tintColor={colors.forest} colors={[colors.forest]} />}>

      {mode === 'home' && !filtered && !loading && !productsError && <><DealShelf language={language} user={user} manage={()=>router.push('/campaigns')} open={p=>router.push({pathname:'/product',params:{id:p.product,pack:p.id}})}/><StoreHighlights products={products}/></>}
      {results && <Pressable accessibilityRole="button" onPress={()=>search('')} style={{paddingVertical:10}}>
        <Text style={styles.filterText}>← {text('मागे','Back','वापस')}</Text>
      </Pressable>}
      {!results && user?.role==='admin' && <Pressable style={{marginVertical:10,padding:16,borderRadius:14,backgroundColor:colors.lime}} onPress={()=>router.push('/owner')}><Text style={{color:colors.forest,fontWeight:'700',fontSize:17}}>{text('मालक · बिलिंग','Owner dashboard · POS','मालिक · बिलिंग')}  ›</Text></Pressable>}
      {!results && user && <Pressable accessibilityRole="button" style={{marginVertical:10,padding:15,borderRadius:16,backgroundColor:colors.forest}} onPress={()=>router.push('/shopping')}>
        <Text style={{fontWeight:'700',fontSize:16,color:'white'}}>{text('पुन्हा खरेदी · आवडत्या वस्तू · याद्या','Buy again · Favourites · Lists','फिर से खरीदें · पसंदीदा · सूचियाँ')}  ›</Text>
      </Pressable>}
      {results && <Text style={styles.sectionTitle}>{text('शोध परिणाम','Search results','खोज के नतीजे')} · {appliedQuery}</Text>}

      <View style={styles.sectionHeading}>
        <Text style={styles.sectionTitle}>{text('किराणा विभाग', 'Browse aisles')}</Text>
        <Text style={styles.sectionMeta}>{categoriesLoading ? '…' : `${visibleCategories.length} ${text('विभाग', 'categories')}`}</Text>
      </View>
      {categoriesError ? <RetryState title={text('विभाग लोड झाले नाहीत', 'Categories could not load')} message={categoriesError} retryLabel={text('पुन्हा प्रयत्न करा', 'Try again')} onRetry={loadCategories} loading={categoriesLoading} /> : <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryStrip}>
        <Pressable accessibilityRole="button" accessibilityState={{ selected: categoryId === 'all' }} onPress={() => setCategoryId('all')} style={[styles.categoryChip, categoryId === 'all' && styles.categoryChipSelected]}>
          <Text style={[styles.categoryChipText, categoryId === 'all' && styles.categoryChipTextSelected]}>{text('सर्व वस्तू', 'All essentials')}</Text>
        </Pressable>
        {visibleCategories.map(item => {
          const selected = categoryId.split(',').includes(String(item.category_id));
          return <Pressable key={item.category_id} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => setCategoryId(old => toggleItem(old === 'all' ? '' : old, String(item.category_id)) || 'all')} style={[styles.categoryChip, selected && styles.categoryChipSelected]}>
            {mode==='categories' && item.image_url && <Image source={{uri:resolveMediaUrl(item.image_url,process.env.EXPO_PUBLIC_API_URL)}} style={{width:50,height:46,borderRadius:8,margin:5}}/>}
            <Text style={[styles.categoryChipText, selected && styles.categoryChipTextSelected]} numberOfLines={1}>{language === 'mr' && item.category_name_mr || categoryLabel(item.category_name, language)}</Text>
          </Pressable>;
        })}
      </ScrollView>}

      {filtered && <Pressable onPress={reset} style={{paddingVertical:10}}><Text style={styles.filterText}>{[brand,minPrice && '₹'+minPrice+'+',maxPrice && '≤ ₹'+maxPrice,inStock && text('उपलब्ध वस्तू','In Stock Only'),rating && '4.5★',text('सर्व फिल्टर काढा','Clear filters','सभी फ़िल्टर हटाएँ')+' ×'].filter(Boolean).join(' · ')}</Text></Pressable>}
      <View style={styles.productHeading}>
        <Text style={styles.productTitle}>{categoryId === 'all' ? text('रोजच्या गरजेच्या वस्तू', 'Everyday Kirana Staples') : categories.filter(item=>categoryId.split(',').includes(String(item.category_id))).map(item=>categoryLabel(item.category_name,language)).join(' · ')}</Text>
        <Text style={styles.productCount}>{loading ? '…' : `${productCount} ${text('वस्तू', 'items')}`}</Text>
      </View>
      {loading ? <View style={styles.emptyState}><Text style={styles.emptyTitle}>{text('वस्तू लोड होत आहेत…', 'Loading groceries…')}</Text></View> : productsError ? <RetryState title={text('वस्तू लोड झाल्या नाहीत', 'Groceries could not load')} message={productsError} retryLabel={text('पुन्हा प्रयत्न करा', 'Try again')} onRetry={() => loadProducts()} /> : products.length ? <View style={styles.productList}>
        {products.map(product => <ProductTile key={product.product_id} product={product} cartItems={cartItems} onQuantity={(quantity,selected,row)=>changeQuantity(selected,row,quantity)} />)}
      </View> : <View style={styles.emptyState}>
        <FigmaIcon name="storefront_store" style={styles.emptyIcon} />
        <Text style={styles.emptyTitle}>{text('वस्तू सापडल्या नाहीत', 'No groceries found')}</Text>
        <Text style={styles.emptyBody}>{text('दुसरा शब्द किंवा विभाग निवडा.', 'Try another search or choose a different aisle.')}</Text>
      </View>}
      <PolicyLinks/>
    </ScrollView>

    {cartQuantity > 0 && <Pressable accessibilityRole="button" onPress={() => router.push('/(tabs)/cart')} style={styles.cartBar}>
      <View style={styles.cartCount}><Text style={styles.cartCountText}>{cartQuantity}</Text></View>
      <View style={styles.cartSummary}><Text style={styles.cartLabel}>{cartQuantity} {text('वस्तू टोपलीत', 'items in basket')}</Text><Text style={styles.cartAmount}>{user ? money(cartTotal) : text('टोपली पहा','View basket')} · {text('अंतिम रक्कम पुढे','review total','कुल देखें')}</Text></View>
      <View style={styles.cartAction}><Text style={styles.cartActionText}>{text('टोपली पहा', 'View cart')}</Text><FigmaIcon name="storefront_arrow" style={styles.arrowIcon} /></View>
    </Pressable>}

    <Modal visible={filterOpen} transparent animationType="slide" onRequestClose={() => setFilterOpen(false)}>
      <View style={styles.modalBackdrop}>
        <View style={styles.filterSheet}>
          <View style={styles.sheetHeader}><Text style={styles.sheetTitle}>{text('ब्रँड आणि किंमत', 'Brand & Price')}</Text><Pressable accessibilityRole="button" accessibilityLabel={text('बंद करा', 'Close')} onPress={() => setFilterOpen(false)} hitSlop={10}><Feather name="x" size={22} color={colors.ink} /></Pressable></View>
          <Text style={styles.sheetLabel}>{text('ब्रँड', 'Brand')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.brandOptions}>
            <Pressable onPress={() => setDraftBrand('')} style={[styles.brandOption, !draftBrand && styles.brandOptionSelected]}><Text style={[styles.brandOptionText, !draftBrand && styles.brandOptionTextSelected]}>{text('सर्व ब्रँड', 'All brands')}</Text></Pressable>
            {brands.map(entry => <Pressable key={entry.name} onPress={() => setDraftBrand(old=>toggleItem(old,entry.name))} style={[styles.brandOption, draftBrand.split(',').includes(entry.name) && styles.brandOptionSelected]}><Text style={[styles.brandOptionText, draftBrand.split(',').includes(entry.name) && styles.brandOptionTextSelected]}>{entry.name}{entry.count ? ` (${entry.count})` : ''}</Text></Pressable>)}
          </ScrollView>
          <Text style={styles.sheetLabel}>{text('किंमत मर्यादा', 'Price range')}</Text>
          <View style={styles.priceInputs}>
            <TextInput accessibilityLabel={text('किमान किंमत', 'Minimum price')} keyboardType="decimal-pad" value={draftMin} onChangeText={setDraftMin} placeholder={text('किमान ₹', 'Min ₹')} placeholderTextColor={colors.muted} style={styles.priceInput} />
            <Text style={styles.priceDash}>—</Text>
            <TextInput accessibilityLabel={text('कमाल किंमत', 'Maximum price')} keyboardType="decimal-pad" value={draftMax} onChangeText={setDraftMax} placeholder={text('कमाल ₹', 'Max ₹')} placeholderTextColor={colors.muted} style={styles.priceInput} />
          </View>
          <View style={styles.sheetButtons}>
            <Pressable accessibilityRole="button" onPress={() => { reset(); }} style={styles.clearButton}><Text style={styles.clearButtonText}>{text('पुसून टाका', 'Clear')}</Text></Pressable>
            <Pressable accessibilityRole="button" onPress={applyFilters} style={styles.applyButton}><Text style={styles.applyButtonText}>{text('वस्तू दाखवा', 'Show items')}</Text></Pressable>
          </View>
        </View>
      </View>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  topChrome: { paddingTop: 10, paddingHorizontal: 16, gap: 10, backgroundColor: 'rgba(248, 248, 242, 0.94)', borderBottomWidth: 1, borderColor: colors.outline, zIndex: 2 },
  villageCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 11, borderRadius: 14, borderWidth: 1, borderColor: colors.outline, backgroundColor: colors.mint, shadowColor: '#173F35', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 1 },
  villageArt: { width: 48, height: 38, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.outline, alignItems: 'center', justifyContent: 'center' },
  villageCopy: { flex: 1, minWidth: 0, gap: 2 },
  villageBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  villagePulseDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.lime },
  villageTitle: { fontFamily: 'InstrumentSans_700Bold', fontSize: 12, color: colors.forest, flexShrink: 1 },
  villageSub: { fontFamily: 'Alata_400Regular', fontSize: 11, lineHeight: 15, color: colors.muted },
  villagePill: { minHeight: 34, paddingHorizontal: 11, borderRadius: 10, borderWidth: 1, borderColor: colors.outline, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  villagePillActive: { backgroundColor: colors.forest, borderColor: colors.forest },
  villagePillText: { fontFamily: 'InstrumentSans_700Bold', fontSize: 11, color: colors.forest },
  villagePillTextActive: { color: '#FFFFFF' },
  content: { paddingTop: 12, paddingHorizontal: 16, paddingBottom: 164, gap: 12 },
  header: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 8 }, storeMark: { height: 38, width: 38, borderRadius: 10, backgroundColor: colors.forest, alignItems: 'center', justifyContent: 'center' }, storeIcon: { width: 20, height: 20 }, storeInfo: { flex: 1, minWidth: 0 }, brand: { fontFamily: 'InstrumentSans_700Bold', fontSize: 16, lineHeight: 20, color: colors.forest }, location: { fontFamily: 'Alata_400Regular', fontSize: 12, lineHeight: 18, color: colors.natural, flexDirection: 'row', alignItems: 'center' }, locationIcon: { width: 14, height: 14, marginRight: 3 }, accountPill: { maxWidth: 96, height: 34, borderRadius: 18, borderWidth: 1, borderColor: colors.outline, backgroundColor: colors.mint, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 10 }, userIcon: { width: 16, height: 16 }, accountText: { fontFamily: 'InstrumentSans_700Bold', fontSize: 11, color: colors.forest }, languageButton: { minWidth: 38, height: 34, borderRadius: 16, borderWidth: 1, borderColor: colors.outline, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 }, languageText: { color: colors.forest, fontFamily: 'InstrumentSans_700Bold', fontSize: 11 },
  searchBar: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.outline, borderRadius: 12, backgroundColor: colors.surface, shadowColor: '#173F35', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 1 }, searchIcon: { width: 20, height: 20 }, searchInput: { flex: 1, minWidth: 0, height: 42, padding: 0, color: colors.ink, fontFamily: 'Alata_400Regular', fontSize: 14 }, micButton: { width: 32, height: 36, alignItems: 'center', justifyContent: 'center' }, listening: { marginTop: -8, color: colors.forest, fontFamily: 'Alata_400Regular', fontSize: 12 },
  filterStrip: { alignItems: 'center', gap: 8, paddingRight: 16, paddingBottom: 8, borderBottomWidth: 1, borderColor: colors.outline }, filterChip: { minHeight: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: colors.outline, backgroundColor: colors.surface }, filterIcon: { width: 16, height: 16 }, filterText: { fontFamily: 'InstrumentSans_700Bold', fontSize: 11, color: colors.ink }, activeFilter: { backgroundColor: colors.natural, borderColor: colors.natural }, activeFilterText: { color: '#FFFFFF' },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 2 }, sectionTitle: { fontFamily: 'InstrumentSans_700Bold', fontSize: 16, lineHeight: 22, color: colors.ink }, sectionMeta: { fontFamily: 'Alata_400Regular', fontSize: 12, color: colors.muted }, categoryStrip: { gap: 8, paddingRight: 16 }, categoryChip: { minHeight: 34, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 13, borderRadius: 18, borderWidth: 1, borderColor: colors.outline, backgroundColor: colors.surface }, categoryChipSelected: { backgroundColor: colors.forest, borderColor: colors.forest }, categoryChipText: { fontFamily: 'InstrumentSans_700Bold', fontSize: 12, color: colors.ink }, categoryChipTextSelected: { color: '#FFFFFF' },
  productHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 3 }, productTitle: { flex: 1, fontFamily: 'InstrumentSans_700Bold', fontSize: 19, lineHeight: 25, letterSpacing: -0.2, color: colors.ink }, productCount: { marginLeft: 8, fontFamily: 'InstrumentSans_700Bold', fontSize: 11, color: colors.forest }, productList: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 }, emptyState: { minHeight: 130, borderWidth: 1, borderColor: colors.outline, borderRadius: 14, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', gap: 6, padding: 18 }, emptyIcon: { width: 20, height: 20 }, emptyTitle: { fontFamily: 'InstrumentSans_700Bold', fontSize: 15, color: colors.ink }, emptyBody: { fontFamily: 'Alata_400Regular', fontSize: 13, color: colors.muted, textAlign: 'center' },
  cartBar: { position: 'absolute', bottom: 8, left: 16, right: 16, minHeight: 58, backgroundColor: colors.forest, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, shadowColor: '#173F35', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 8, elevation: 4 }, cartCount: { height: 26, minWidth: 26, borderRadius: 13, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }, cartCountText: { color: colors.forest, fontFamily: 'SplineSansMono_400Regular', fontSize: 12, fontWeight: '700' }, cartSummary: { flex: 1, minWidth: 0 }, cartLabel: { color: '#FFFFFF', fontFamily: 'InstrumentSans_700Bold', fontSize: 13 }, cartAmount: { color: '#F0F5E9', opacity: 0.92, fontFamily: 'SplineSansMono_400Regular', fontSize: 10, marginTop: 2 }, cartAction: { flexDirection: 'row', alignItems: 'center', gap: 3 }, cartActionText: { color: '#FFFFFF', fontFamily: 'InstrumentSans_700Bold', fontSize: 12 }, arrowIcon: { width: 18, height: 18 },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(32,41,35,0.38)' }, filterSheet: { backgroundColor: colors.canvas, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 18, paddingTop: 17, paddingBottom: 30, gap: 14 }, sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, sheetTitle: { fontFamily: 'InstrumentSans_700Bold', color: colors.ink, fontSize: 18 }, sheetLabel: { fontFamily: 'InstrumentSans_700Bold', color: colors.ink, fontSize: 14 }, brandOptions: { gap: 8 }, brandOption: { minHeight: 36, borderRadius: 18, paddingHorizontal: 13, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.outline, backgroundColor: '#FFFFFF' }, brandOptionSelected: { backgroundColor: colors.forest, borderColor: colors.forest }, brandOptionText: { fontFamily: 'Alata_400Regular', color: colors.ink, fontSize: 12 }, brandOptionTextSelected: { color: '#FFFFFF' }, priceInputs: { flexDirection: 'row', alignItems: 'center', gap: 9 }, priceInput: { flex: 1, minHeight: 44, borderWidth: 1, borderColor: colors.outline, borderRadius: 10, backgroundColor: '#FFFFFF', paddingHorizontal: 11, color: colors.ink, fontFamily: 'SplineSansMono_400Regular', fontSize: 13 }, priceDash: { color: colors.muted }, sheetButtons: { flexDirection: 'row', gap: 9, marginTop: 2 }, clearButton: { flex: 1, height: 46, borderWidth: 1, borderColor: colors.outline, backgroundColor: colors.mint, borderRadius: 10, alignItems: 'center', justifyContent: 'center' }, clearButtonText: { color: colors.forest, fontFamily: 'InstrumentSans_700Bold', fontSize: 14 }, applyButton: { flex: 1.5, height: 46, backgroundColor: colors.forest, borderRadius: 10, alignItems: 'center', justifyContent: 'center' }, applyButtonText: { color: '#FFFFFF', fontFamily: 'InstrumentSans_700Bold', fontSize: 14 },
});
