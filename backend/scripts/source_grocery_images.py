raise SystemExit("Disabled: this legacy image downloader writes into persistent backend/uploads. Use the reviewed Supabase Storage staging workflow instead.")

import urllib.request, urllib.parse, json, pathlib, time
root=pathlib.Path(__file__).resolve().parents[2]
names=['Whole wheat grain flour being scooped.jpg','Thai jasmine rice uncooked.jpg','Basmati Rice India, raw.jpg','Toor dal.jpg','Moong Dal.jpg','Chickpea BNC.jpg','Poha.jpg','Sa semolina far.jpg','Gram flour AvL.jpg','Peanut oil bottle.jpg','Sugar white.jpg','Table salt with salt shaker V1.jpg','Kunyit Bubuk.jpg','BolivianChilePowder2.JPG','Assam CTC Hanamizuki 2009.JPG']
def get(url):
 for attempt in range(5):
  try:return urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'HariOmGroceryDemo/1.0 (educational catalog; Wikimedia attribution retained)'}),timeout=45).read()
  except Exception:
   if attempt==4:raise
   time.sleep(5*(attempt+1))
u='https://commons.wikimedia.org/w/api.php?'+urllib.parse.urlencode(dict(action='query',format='json',titles='|'.join('File:'+n for n in names),prop='imageinfo',iiprop='url|extmetadata',iiurlwidth=600))
pages=json.loads(get(u))['query']['pages']
byname={p['title'][5:]:p for p in pages.values()}
out=root/'backend/uploads/products/grocery-demo';out.mkdir(parents=True,exist_ok=True)
manifest=[]
for i,name in enumerate(names):
 p=byname.get(name,{})
 if 'imageinfo' not in p:
  print('MISSING',i+10001,name,flush=True);continue
 info=p['imageinfo'][0];url=info.get('thumburl',info['url']);ext=pathlib.Path(urllib.parse.urlparse(url).path).suffix.lower()
 target=out/(str(10001+i)+ext)
 if not target.exists():target.write_bytes(get(url))
 manifest.append(dict(product_id=10001+i,file=str(target.relative_to(root)).replace('\\','/'),source=info['descriptionurl'],metadata=info.get('extmetadata',{})))
 print('SAVED',name,target.stat().st_size,flush=True)
 time.sleep(1)
(root/'docs/product/grocery-image-attribution.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
