import {ClubHome,Target,Poster} from './Club';
import {useNavigate} from 'react-router-dom';
import { useState, useEffect } from 'react';
import api from './lib/axios';
import './pages/shopping.css';
import { Box, Label, Button, Field } from './shoppingUI';
const words = (l) => (en, mr, hi) => (l === 'mr' ? mr : l === 'hi' ? hi : en);
const title = (p, l) => (p[l] || p.name) + ' · ' + p.size;
function timeLeft(end, now) {
  const m = Math.ceil((Date.parse(end) - now) / 60000);
  return Math.floor(m / 60) + 'h ' + (m % 60) + 'm';
}
export function Offers({ offers = [], language: l, apply, open, code }) {
  const t = words(l);
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    if (!offers.length) return;
    const timer = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [offers.length]);
  const live = offers.filter((o) => !o.ends || Date.parse(o.ends) > now);
  if (!live.length) return null;
  const best = live.filter((o) => o.saving > 0).sort((a, b) => b.saving - a.saving)[0];
  return (
    <Box>
      <Label strong>
        {apply ? t('Coupon centre', 'कूपन केंद्र', 'कूपन केंद्र') : t('Today’s deals', 'आजच्या ऑफर', 'आज के ऑफर')}
      </Label>
      {live.map((o) => (
        <Box card key={o.code}>
          <Label strong>{o[l] || o.en || o.code}</Label>
          <Label>
            {o.type === 'percentage'
              ? o.value + '%'
              : o.type === 'fixed'
                ? '₹' + o.value
                : t('Free delivery', 'मोफत वितरण', 'मुफ़्त डिलीवरी')}{' '}
            {o.type !== 'free_shipping' && t('off', 'सूट', 'छूट')} · {o.code}
          </Label>
          {o.ends && (
            <Label>
              {t('Ends in', 'शिल्लक वेळ', 'शेष समय')} {timeLeft(o.ends, now)}
            </Label>
          )}
          {o.min > 0 && (
            <Label>
              {t('Minimum order', 'किमान खरेदी', 'न्यूनतम ऑर्डर')} ₹{o.min}
            </Label>
          )}
          {o.cap > 0 && (
            <Label>
              {t('Maximum savings', 'कमाल बचत', 'अधिकतम बचत')} ₹{o.cap}
            </Label>
          )}
          {o.items?.map((p) =>
            open ? (
              <Button key={p.id} title={p.qty + ' × ' + title(p, l) + ' ›'} action={() => open(p)} />
            ) : (
              <Label key={p.id}>
                {p.qty} × {title(p, l)}
              </Label>
            ),
          )}
          {o.items?.length > 0 && (
            <Label>
              {t(
                'One discount per order on the listed quantities',
                'दिलेल्या प्रमाणावर प्रति ऑर्डर एक सवलत',
                'दी गई मात्रा पर प्रति ऑर्डर एक छूट',
              )}
            </Label>
          )}
          {apply &&
            (o.saving > 0 ? (
              <Button
                active={o === best}
                disabled={code === o.code}
                title={
                  (code === o.code
                    ? t('Applied', 'लागू केले', 'लागू किया')
                    : o === best
                      ? t('Apply best coupon', 'सर्वोत्तम कूपन वापरा', 'सबसे अच्छा कूपन लगाएँ')
                      : t('Apply', 'वापरा', 'लगाएँ')) +
                  ' · −₹' +
                  o.saving
                }
                action={() => apply(o.code)}
              />
            ) : (
              <Label>
                {o.gap > 0
                  ? t('Spend another', 'आणखी खरेदी करा', 'और खरीदें') + ' ₹' + o.gap
                  : t('Not eligible for this cart', 'या टोपलीसाठी पात्र नाही', 'इस कार्ट पर लागू नहीं')}
              </Label>
            ))}
        </Box>
      ))}
    </Box>
  );
}
export function DealShelf({ language: l, user, open, manage }) {
  const navigate=useNavigate();
  const [all, set] = useState(null),
    [mine, personal] = useState(null);
  useEffect(() => {
    let live = true;
    api
      .get('/deals')
      .then((r) => {
        if (live) set(r.data);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    let live = true;
    if (user)
      api
        .get('/deals/me')
        .then((r) => {
          if (live) personal({ ...r.data, owner: user.userId });
        })
        .catch(() => {});
    return () => {
      live = false;
    };
  }, [user]);
  const t = words(l),
    me = user && mine?.owner === user.userId ? mine : null;
  const buttons = (items) => (
    <Box row>
      {items.map((p) => (
        <Button key={p.id} title={title(p, l) + ' ›'} action={() => open(p)} />
      ))}
    </Box>
  );
  return (
    <Box>
      {!!user&&<Button title={t('Orders, deliveries & help','ऑर्डर, वितरण व मदत','ऑर्डर, डिलीवरी और मदद')} action={()=>navigate('/care')}/>}
      <ClubHome user={user} language={l} open={open} go={()=>navigate('/club')}/>
      {user?.role === 'admin' && (
        <Button title={t('Manage offers', 'ऑफर व्यवस्थापन', 'ऑफर प्रबंधन')} action={manage} />
      )}
      {me?.alerts?.map((p) => (
        <Box card key={p.id}>
          <Label strong>{t('Back in stock', 'पुन्हा उपलब्ध', 'फिर उपलब्ध')}</Label>
          {buttons([p])}
          <Button
            title={t('Dismiss', 'काढा', 'हटाएँ')}
            action={async () => {
              try {
                await api.post('/deals/watch', { id: p.id, remove: true });
                personal({ ...me, alerts: me.alerts.filter((a) => a.id !== p.id) });
              } catch {
                /* keep for next visit */
              }
            }}
          />
        </Box>
      ))}
      <Offers language={l} offers={all?.offers} open={open} />
      {!!me?.picks?.length && (
        <Box card>
          <Label strong>{t('Based on your orders', 'तुमच्या खरेदीवरून', 'आपके ऑर्डर के आधार पर')}</Label>
          {buttons(me.picks)}
        </Box>
      )}
      {!!all?.pairs?.length && (
        <Box card>
          <Label strong>
            {t('Frequently bought together', 'एकत्र खरेदी केलेल्या वस्तू', 'अक्सर साथ खरीदे जाते हैं')}
          </Label>
          {buttons(all.pairs)}
        </Box>
      )}
    </Box>
  );
}
export function Watch({ id, language: l }) {
  const t = words(l),
    [message, say] = useState('');
  return (
    <Button
      title={message || t('Notify when available', 'उपलब्ध झाल्यावर कळवा', 'स्टॉक आने पर बताएँ')}
      action={async () => {
        try {
          await api.post('/deals/watch', { id });
          say(t('Alert saved', 'सूचना जतन केली', 'सूचना सहेजी गई'));
        } catch (e) {
          say(
            e.response?.status === 401
              ? t('Sign in first', 'आधी लॉग इन करा', 'पहले लॉग इन करें')
              : t('Refresh and retry', 'पुन्हा प्रयत्न करा', 'फिर कोशिश करें'),
          );
        }
      }}
    />
  );
}
const blank = {
  code: '',
  en: '',
  mr: '',
  hi: '',
  start: '',
  end: '',
  type: 'percentage',
  value: '',
  cap: '',
  min: '0',
  margin: '',
  limit: '',
  per: '1',
  items: [],
};
export function Campaigns({ language: l = 'en' }) {
  const t = words(l);
  const [data, set] = useState(null),
    [form, change] = useState(blank),
    [note, say] = useState(''),
    [busy, wait] = useState(false),
    [filter, search] = useState('');
  async function run(body) {
    wait(true);
    say('');
    try {
      const r = body ? await api.post('/admin/deals', body) : await api.get('/admin/deals');
      set(r.data);
      if (body) {
        change(blank);
        search('');
        say(t('Saved', 'जतन केले', 'सहेजा गया'));
      }
    } catch (e) {
      say(e.response?.data?.message || t('Try again', 'पुन्हा प्रयत्न करा', 'फिर कोशिश करें'));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    let active = true;
    api
      .get('/admin/deals')
      .then((r) => {
        if (active) set(r.data);
      })
      .catch(() => {
        if (active) say('Unable to load promotions');
      });
    return () => {
      active = false;
    };
  }, []);
  const fields = {
    code: t('Coupon code', 'कूपन कोड', 'कूपन कोड'),
    en: 'Banner · English',
    mr: 'बॅनर · मराठी',
    hi: 'बैनर · हिन्दी',
    start: t('Start', 'सुरुवात', 'शुरू'),
    end: t('End', 'समाप्ती', 'समाप्ति'),
    value: t('Discount', 'सवलत', 'छूट') + (form.type === 'percentage' ? ' %' : ' ₹'),
    cap: t('Maximum discount ₹', 'कमाल सवलत ₹', 'अधिकतम छूट ₹'),
    min: t('Minimum order ₹', 'किमान खरेदी ₹', 'न्यूनतम ऑर्डर ₹'),
    margin: t('Minimum gross margin %', 'किमान नफा %', 'न्यूनतम लाभ %'),
    limit: t('Total uses', 'एकूण वापर', 'कुल उपयोग'),
    per: t('Uses per customer', 'प्रति ग्राहक वापर', 'प्रति ग्राहक उपयोग'),
  };
  const setField = (k, v) => change((f) => ({ ...f, [k]: v }));
  const save = t('Save paused', 'निष्क्रिय जतन करा', 'निष्क्रिय सहेजें');
  const msg = note && <Label warn>{note}</Label>;
  if (!data)
    return (
      <Box>
        {msg}
        <Button
          disabled={busy}
          title={t('Load campaigns', 'मोहिमा पहा', 'अभियान देखें')}
          action={() => run()}
        />
      </Box>
    );
  return (
    <Box>
      <Label heading>{t('Promotions', 'ऑफर व्यवस्थापन', 'ऑफर प्रबंधन')}</Label>
      {msg}
      {data.campaigns.map((c) => (
        <Box card key={c.code}>
          {c.status==='active'&&<Poster c={c} language={l}/>}
          <Label strong>
            {c.code} · {c[l] || c.en} · {c.status}
          </Label>
          <Label>
            {c.start} – {c.end} IST · {c.type === 'fixed' ? '₹' + c.value : c.value + '%'}
          </Label>
          <Label>
            {t('Uses / limit', 'वापर / मर्यादा', 'उपयोग / सीमा')} {c.uses}/{c.limit} ·{' '}
            {t('Completed sales', 'पूर्ण विक्री', 'पूर्ण बिक्री')} ₹{c.sales}
          </Label>
          <Label>
            {t('Discounts', 'सवलती', 'छूट')} ₹{c.spend} ·{' '}
            {t('Promoted packs gross profit', 'ऑफर पॅकचा नफा', 'ऑफर पैक का लाभ')} ₹{c.profit} ·{' '}
            {Number(c.net) > 0 ? ((100 * Number(c.profit)) / Number(c.net)).toFixed(1) + '%' : '—'}
          </Label>
          <Box row>
            <Button
              disabled={busy}
              title={
                c.status === 'active' ? t('Pause', 'थांबवा', 'रोकें') : t('Activate', 'सुरू करा', 'सक्रिय करें')
              }
              action={() => run({ toggle: c.code, active: c.status !== 'active' })}
            />
            <Button
              disabled={busy}
              title={t('Edit', 'संपादन', 'बदलें')}
              action={() => {
                change(c);
                search('');
              }}
            />
          </Box>
        </Box>
      ))}
      <Target form={form} setField={setField} language={l}/>
      <Label strong>{t('Schedule a deal · IST', 'ऑफर वेळ · IST', 'ऑफर समय · IST')}</Label>
      <Box row>
        {['percentage', 'fixed'].map((k) => (
          <Button
            key={k}
            title={k === 'fixed' ? '₹' : '%'}
            active={form.type === k}
            action={() => setField('type', k)}
          />
        ))}
      </Box>
      <div className="campaign-fields">
        {Object.entries(fields).map(([k, v]) => (
          <Box key={k}>
            <Label>{v}</Label>
            <Field
              placeholder={['start', 'end'].includes(k) ? 'YYYY-MM-DD HH:mm' : v}
              value={String(form[k] ?? '')}
              change={(x) => setField(k, x)}
            />
          </Box>
        ))}
      </div>
      <Label strong>
        {t('Select packs · slowest sellers first', 'पॅक निवडा · कमी विक्री प्रथम', 'पैक चुनें · कम बिक्री पहले')}
      </Label>
      <Label>
        {t(
          'One pack for a deal, increase quantity for bulk or select multiple packs for a combo.',
          'एक पॅक, अधिक प्रमाण किंवा कॉम्बोसाठी अनेक पॅक निवडा.',
          'एक पैक, अधिक मात्रा या कॉम्बो के लिए कई पैक चुनें।',
        )}
      </Label>
      <Field value={filter} change={search} placeholder={t('Find pack', 'पॅक शोधा', 'पैक खोजें')} />
      <div className="campaign-packs">
        {data.packs
          .filter(
            (p) =>
              form.items.some((x) => x.id === p.id) ||
              title(p, l).toLowerCase().includes(filter.toLowerCase()),
          )
          .map((p) => {
            const item = form.items.find((x) => x.id === p.id);
            return (
              <Box card key={p.id}>
                <Button
                  title={(item ? '✓ ' : '+ ') + title(p, l) + ' · ₹' + p.price}
                  active={!!item}
                  action={() =>
                    setField(
                      'items',
                      item
                        ? form.items.filter((x) => x.id !== p.id)
                        : [...form.items, { id: p.id, qty: 1, cost: p.cost || '' }],
                    )
                  }
                />
                <Label>
                  {t('Stock', 'साठा', 'स्टॉक')} {p.stock} ·{' '}
                  {t('Sold in 30 days', '३० दिवसांची विक्री', '३० दिन की बिक्री')} {p.sold}
                </Label>
                {item &&
                  ['qty', 'cost'].map((k) => (
                    <Box key={k}>
                      <Label>
                        {k === 'qty'
                          ? t('Required packs', 'पॅक संख्या', 'पैक संख्या')
                          : t('Unit cost ₹', 'खरेदी किंमत ₹', 'लागत ₹')}
                      </Label>
                      <Field
                        placeholder={k}
                        value={String(item[k])}
                        change={(v) =>
                          setField(
                            'items',
                            form.items.map((x) => (x.id === p.id ? { ...x, [k]: v } : x)),
                          )
                        }
                      />
                    </Box>
                  ))}
              </Box>
            );
          })}
      </div>
      {msg}
      <Button active disabled={busy || !form.items.length} title={save} action={() => run(form)} />
    </Box>
  );
}
