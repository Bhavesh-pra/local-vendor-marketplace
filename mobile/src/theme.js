export const colors = {
  canvas: '#FFF8F6',
  surface: '#FFFFFF',
  paprika: '#96220E',
  pine: '#1E463A',
  mint: '#BEE9D8',
  outline: '#E0BFB9',
  ink: '#251816',
  muted: '#59413C',
  available: '#1E463A',
  unavailable: '#A9271A',
  due: '#896200',
};

export const space = { xs: 4, sm: 8, md: 12, base: 16, lg: 24, xl: 32 };
export const radius = { control: 8, card: 12 };
export const marathi = {
  home: 'घर', categories: 'विभाग', cart: 'टोपली', udhari: 'उधारी', orders: 'ऑर्डर',
  search: 'किराणा शोधा', voice: 'बोला आणि शोधा', add: 'जोडा', available: 'उपलब्ध',
  outOfStock: 'सध्या उपलब्ध नाही', empty: 'अजून काही जोडलेले नाही',
};
export const categoryLabel = (name, language='mr') => {
  if(language!=='mr')return name;
  const labels={
    'beverages':'पेय','dairy & breakfast':'दूध आणि नाश्ता','fresh produce':'ताजी भाजी','fruits & vegetables':'फळे आणि भाजी',
    'grains & pulses':'धान्य आणि डाळी','grocery':'किराणा','groceries':'किराणा','home care':'घर स्वच्छता',
    'personal care':'वैयक्तिक काळजी','snacks':'खाऊ','staples':'धान्य','others':'इतर',
  };
  return labels[String(name||'').trim().toLowerCase()]||name;
};
