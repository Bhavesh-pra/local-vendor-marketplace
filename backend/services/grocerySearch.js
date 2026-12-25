// Whole tokens only. Keep unknown words for normal English and Marathi search.
const groups = {
  rice:'chaaval tandal chawal chaawal chaval tandul taandul tandool taandool तांदूळ तांदुल तांदुळ तांदूल चावल',
  atta:'aata aatta ata आटा पीठ', sugar:'sakhar saakhar shakkar shakar chini cheeni साखर चीनी शक्कर',
  oil:'tel तेल', tea:'chaha chai chaay चाय चहा', soap:'sabun साबण साबुन',
  dal:'daal दाल डाळ', toor:'tur arhar tuvar तूर अरहर', moong:'mung मूंग मूँग मूग',
  salt:'namak mith मीठ नमक', turmeric:'haldi halad हळद हल्दी', chilli:'mirchi मिर्च मिरची',
  rava:'rawa suji sooji रवा सूजी', cumin:'jira jeera जिरे जीरा', besan:'बेसन',
  groundnut:'shengdana mungfali मूंगफली शेंगदाणा', basmati:'बासमती', chana:'चना हरभरा',
  mustard:'mohri मोहरी राई', coriander:'dhaniya dhane धनिया धणे', poha:'पोहे पोहा'
};
const aliases = new Map(Object.entries(groups).flatMap(([word,forms]) =>
  forms.split(' ').map(form => [form.normalize('NFC'),word])));
function grocerySearch(value) {
  if (typeof value !== 'string') return '';
  // Ignore pasted quotation marks, keyboard punctuation and invisible separators before alias lookup.
  const cleaned = value.normalize('NFC').replace(/[\u200B-\u200D\uFEFF]/gu,'')
    .replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu,'').trim().toLowerCase();
  const tokens = cleaned.split(/\s+/);
  const mapped = tokens.map(token=>aliases.get(token) || token);
  return mapped.some(token=>/[\u0900-\u097f]/.test(token)) ? cleaned : mapped.join(' ');
}
const names = require('./groceryNames.json');
const hindi = require('./hindiProducts.json');
const filler = new Set(['ka','ke','ki','aur','ani','and','का','के','की','और','आणि']);
function words(text) {
  return String(text || '').normalize('NFC').toLowerCase().replace(/[\u200B-\u200D\uFEFF]/gu,'')
    .split(/[^\p{L}\p{M}\p{N}]+/u).filter(word => word && !filler.has(word));
}

// Optimal string alignment distance, including adjacent transpositions.
function distance(a,b) {
  const rows = [Array.from({length:b.length+1},(_,i)=>i)];
  for (let i=1;i<=a.length;i++) {
    const row = rows[i] = [i];
    for (let j=1;j<=b.length;j++) {
      row[j] = Math.min(rows[i-1][j]+1,row[j-1]+1,rows[i-1][j-1]+Number(a[i-1]!==b[j-1]));
      if (i>1 && j>1 && a[i-1]===b[j-2] && a[i-2]===b[j-1]) {
        row[j] = Math.min(row[j],rows[i-2][j-2]+1);
      }
    }
  }
  return rows[a.length][b.length];
}

// Keep tied spellings until the rest of the phrase can disambiguate them.
function candidatesFor(word, vocabulary, inPhrase) {
  if (vocabulary.has(word) || aliases.has(word)) return [word];
  const prefixes = [...vocabulary].filter(term => term.startsWith(word));
  if (prefixes.length) return prefixes;
  if (word.length < (inPhrase ? 3 : 4) || word.length > 32 || /\d/.test(word)) return [];
  let best = word.length >= 8 || (inPhrase && word.length >= 6) ? 2 : 1;
  const options = [];
  for (const term of vocabulary) {
    if (term.length < 4 || Math.abs(term.length - word.length) > best) continue;
    const score = distance(word,term);
    if (score > best) continue;
    if (score < best) options.length = 0;
    best = score;
    options.push(term);
  }
  return options;
}

function matchGroceries(products, query) {
  const tokens = words(query);
  if (!tokens.length || tokens.length>12) return null;
  const index = products.map(product => {
    const name = product.product_name;
    const terms = [name,product.product_name_mr,hindi[name],product.brand,product.category_name,
      ...(Object.hasOwn(names,name) ? names[name] : [])].flatMap(words);
    return {product,terms:new Set(terms.flatMap(term=>[term,aliases.get(term) || term]))};
  });
  const vocabulary = new Set(index.flatMap(entry=>[...entry.terms]));
  const has = (entry,word) => entry.terms.has(word) || entry.terms.has(aliases.get(word));
  const choices = tokens.map(word => candidatesFor(word,vocabulary,tokens.length > 1));
  const hits = index.filter(entry => choices.every(options => options.some(w => has(entry,w))));
  if (!hits.length) return null;

  const fixed = [...tokens];
  for (const [i,options] of choices.entries()) {
    if (options.some(w => w.startsWith(tokens[i]))) continue;
    // If equally close words point to different products (rice vs rose), avoid guessing.
    const shared = options.find(w => hits.every(entry => has(entry,w)));
    if (!shared) return null;
    fixed[i] = shared;
  }
  return {
    matches: hits.map(entry => entry.product),
    correction: fixed.some((w,i) => w !== tokens[i]) ? fixed.join(' ') : null
  };
}

async function searchGroceries(database, query) {
  if (!query || typeof query!=='string' || query.trim().length<2 || query.length>160) return null;
  const products = await database.all("SELECT p.product_id,p.product_name,p.product_name_mr,p.brand,c.category_name FROM products p JOIN categories c ON c.category_id=p.category_id WHERE p.product_status='active' AND c.category_slug LIKE 'kirana-%' ORDER BY p.product_id");
  return matchGroceries(products,query);
}

module.exports = { grocerySearch, searchGroceries, matchGroceries };
