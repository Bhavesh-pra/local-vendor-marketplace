export const colors = {
  canvas: '#F8F8F2',
  surface: '#FFFFFF',
  paprika: '#173F35',
  forest: '#173F35',
  forestHover: '#245B49',
  pine: '#4E8B62',
  natural: '#4E8B62',
  mint: '#F0F5E9',
  paleGreen: '#F0F5E9',
  paleGreenHover: '#E5EFDA',
  lime: '#A3D977',
  amber: '#E9A23B',
  amberBg: '#FEF6E7',
  outline: '#E5E9E2',
  ink: '#202923',
  muted: '#747D76',
  available: '#173F35',
  unavailable: '#B91C1C',
  due: '#9A5B00',
};

export const space = { xs: 4, sm: 8, md: 12, base: 16, lg: 24, xl: 32 };
export const radius = { control: 10, card: 14 };
export const marathi = {
  home: 'घर', categories: 'विभाग', cart: 'टोपली', udhari: 'उधारी', orders: 'ऑर्डर',
  search: 'किराणा शोधा', voice: 'बोला आणि शोधा', add: 'जोडा', available: 'उपलब्ध',
  outOfStock: 'सध्या उपलब्ध नाही', empty: 'अजून काही जोडलेले नाही',
};
export const categoryLabel = (name, language='en') => {
  if(language==='hi')return ({
    'bath & personal care':'स्नान और देखभाल','breakfast staples':'नाश्ते का सामान','cooking essentials':'रसोई का सामान','flours':'आटा','home cleaning':'घर की सफ़ाई','pulses':'दालें','rice & grains':'चावल और अनाज','snacks':'नमकीन','spices':'मसाले','tea & beverages':'चाय और पेय',
    'beverages':'पेय','dairy & breakfast':'दूध और नाश्ता','fresh produce':'ताज़ी सब्ज़ियाँ','fruits & vegetables':'फल और सब्ज़ियाँ',
    'grains & pulses':'अनाज और दालें','grocery':'किराना','groceries':'किराना','home care':'घर की सफ़ाई',
    'personal care':'व्यक्तिगत देखभाल','staples':'अनाज','others':'अन्य',
  })[String(name||'').trim().toLowerCase()] || name;
  if(language!=='mr')return name;
  const labels={
    'bath & personal care':'आंघोळ व स्वच्छता','breakfast staples':'नाश्त्याचे साहित्य','cooking essentials':'स्वयंपाकाचे साहित्य','flours':'पीठ','home cleaning':'घर स्वच्छता','pulses':'डाळी','rice & grains':'तांदूळ व धान्य','spices':'मसाले','tea & beverages':'चहा व पेय',
    'beverages':'पेय','dairy & breakfast':'दूध आणि नाश्ता','fresh produce':'ताजी भाजी','fruits & vegetables':'फळे आणि भाजी',
    'grains & pulses':'धान्य आणि डाळी','grocery':'किराणा','groceries':'किराणा','home care':'घर स्वच्छता',
    'personal care':'वैयक्तिक काळजी','snacks':'खाऊ','staples':'धान्य','others':'इतर',
  };
  return labels[String(name||'').trim().toLowerCase()]||name;
};
