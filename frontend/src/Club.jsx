import { useState, useEffect } from 'react';
import { Box, Label, Button, Field } from './shoppingUI';
import { api, share, pdf } from './counterFiles';

const words = (l) => (s) => s.split('|')[l === 'mr' ? 1 : l === 'hi' ? 2 : 0] || s.split('|')[0];
const money = (v) => '₹' + Number(v || 0).toFixed(2);
const sections = {
  wallet: 'Rewards|बक्षिसे|इनाम',
  planner: 'Monthly groceries|मासिक किराणा|मासिक राशन',
  inbox: 'Inbox|सूचना|सूचनाएँ',
  admin: 'Customers & rewards|ग्राहक व बक्षिसे|ग्राहक और इनाम',
};
const preferences = {
  offers: 'Offers & price drops|ऑफर व कमी दर|ऑफ़र और कीमत में कमी',
  reminders: 'List, cart and Udhari reminders|यादी, टोपली व उधारी स्मरण|सूची, कार्ट और उधार रिमाइंडर',
  personal: 'Personalise using my views|मी पाहिलेल्या वस्तू वापरा|मेरे देखे उत्पाद इस्तेमाल करें',
  push: 'Android push alerts|Android सूचना|Android अलर्ट',
};
const groups = {
  recent: 'Recently viewed|अलीकडे पाहिलेले|हाल ही में देखे',
  forgot: 'Need these again?|पुन्हा हवेत का?|फिर चाहिए?',
  popular: 'Popular at our store|दुकानात लोकप्रिय|दुकान में लोकप्रिय',
  alternatives: 'Similar items in stock|उपलब्ध पर्याय|उपलब्ध विकल्प',
  festival: 'Festival picks|सणासाठी खास|त्योहार के लिए खास',
};
const segments = {
  all: 'Everyone|सर्व|सभी',
  new: 'New|नवीन|नए',
  regular: 'Regular|नियमित|नियमित',
  high: 'High spend|मोठी खरेदी|अधिक खरीद',
  idle: '30+ days|३०+ दिवस|३०+ दिन',
  lost: '90+ days|९०+ दिवस|९०+ दिन',
  due: 'Udhari|उधारी|उधार',
  first: 'First order|पहिली खरेदी|पहली खरीद',
};
const formats = {
  standard: 'Combo / bulk / flash|कॉम्बो / घाऊक / झटपट|कॉम्बो / थोक / सीमित समय',
  bogo: 'Buy 1 get 1|एकावर एक मोफत|एक पर एक मुफ्त',
  gift: 'Gift · last pack free|भेट · शेवटचा पॅक मोफत|उपहार · आखिरी पैक मुफ्त',
  festival: 'Festival|सण|त्योहार',
};
const rules = {
  rate: 'Points per ₹100|₹१०० मागे गुण|₹१०० पर अंक',
  min: 'Minimum spend ₹|किमान खर्च ₹|न्यूनतम खर्च ₹',
  cap: 'Redemption limit ₹|वापर मर्यादा ₹|अंक उपयोग सीमा ₹',
  percent: 'Max discount %|कमाल सूट %|अधिकतम छूट %',
  margin: 'Minimum margin %|किमान नफा %|न्यूनतम लाभ %',
  expiry: 'Expiry in days|वैधता दिवस|वैधता दिन',
  birthday: 'Birthday bonus|वाढदिवस गुण|जन्मदिन बोनस',
  referral: 'Referral bonus|निमंत्रण गुण|रेफरल बोनस',
  festival: 'Festival bonus|सणाचे गुण|त्योहार बोनस',
  date: 'Festival YYYY-MM-DD|सण YYYY-MM-DD|त्योहार YYYY-MM-DD',
};
const name = (p, l) => (p[l] || p.name) + ' · ' + p.size;
export function Target({ language, form, setField }) {
  const t = words(language);
  return (
    <Box>
      {[
        ['format', formats, 'standard'],
        ['segment', segments, 'all'],
      ].map(([k, m, def]) => (
        <Box row key={k}>
          {Object.entries(m).map(([v, label]) => (
            <Button key={v} title={t(label)} active={(form[k] || def) === v} action={() => setField(k, v)} />
          ))}
        </Box>
      ))}
      <Label>
        {t(
          'For gifts add the free pack last. For 1+1 choose two of one pack. Enter a cap that covers its price. The customer adds all packs.|भेट शेवटी निवडा. १+१ साठी एकाच पॅकचे दोन नग घ्या. मर्यादा किंमतीइतकी ठेवा. ग्राहक सर्व पॅक जोडतो.|उपहार अंत में चुनें। १+१ में एक ही पैक के दो नग चुनें। सीमा कीमत जितनी रखें। ग्राहक सभी पैक जोड़े।',
        )}
      </Label>
    </Box>
  );
}
export function Poster({ c, language }) {
  const t = words(language),
    [fail, error] = useState(false);
  const text = [
    'HariOm Kirana',
    c[language] || c.en,
    c.code + ' · ' + t(segments[c.segment || 'all']),
    c.start + ' – ' + c.end + ' IST',
    t('Minimum|किमान|न्यूनतम') + ' ₹' + c.min,
    'https://hariom-kirana.vercel.app',
  ].join('\n');
  const run = async (fn) => {
    try {
      await fn();
    } catch {
      error(true);
    }
  };
  return (
    <Box row>
      <Button title={t('Share|पाठवा|साझा करें')} action={() => run(() => share(text))} />
      <Button
        title={t('Poster PDF|पोस्टर PDF|पोस्टर PDF')}
        action={() =>
          run(() =>
            pdf(
              '<meta charset="utf-8"><div style="border:12px solid #18543e;padding:48px;font: bold 26px/2 sans-serif;text-align:center;white-space:pre-line;color:#18543e">' +
                text.replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
                '</div>',
            ),
          )
        }
      />
      {fail && <Label>{t('Try again|पुन्हा प्रयत्न करा|पुनः प्रयास करें')}</Label>}
    </Box>
  );
}
export function ClubHome({ language: l, user, open, go }) {
  const [data, set] = useState(null),
    t = words(l),
    id = user?.userId;
  useEffect(() => {
    let live = true;
    if (id)
      api
        .get('/club/home')
        .then((r) => {
          if (live) set({ ...r.data, id });
        })
        .catch(() => {});
    return () => {
      live = false;
    };
  }, [id]);
  if (!id) return null;
  const d = data?.id === id ? data : {};
  return (
    <Box card>
      <Button
        active
        title={
          t('Rewards · Monthly groceries · Inbox|बक्षिसे · मासिक किराणा · सूचना|इनाम · मासिक राशन · सूचनाएँ') +
          (d.unread ? ' (' + d.unread + ')' : '')
        }
        action={go}
      />
      {d.offers?.map((c) => (
        <Label strong key={c.code}>
          {c[l] || c.en} · {c.code}
        </Label>
      ))}
      {Object.entries(groups).map(([k, label]) =>
        d[k]?.length ? (
          <Box key={k}>
            <Label strong>{t(label)}</Label>
            <Box row>
              {d[k].map((p) => (
                <Button key={p.id} title={name(p, l) + ' · ₹' + p.price} action={() => open(p)} />
              ))}
            </Box>
          </Box>
        ) : null,
      )}
    </Box>
  );
}
export function Club({ language: l, back, lists, cart, promos }) {
  const t = words(l),
    [d, set] = useState(null),
    [tab, page] = useState('wallet'),
    [form, fields] = useState({}),
    [note, say] = useState(''),
    [busy, wait] = useState(false),
    [index, pick] = useState(0),
    [confirm, ask] = useState(null);
  const change = (k, v) => {
    fields((x) => ({ ...x, [k]: v }));
    ask(null);
  };
  const failed = t('Check the details and refresh|माहिती तपासा व पुन्हा पहा|जानकारी जाँचें और पुनः लोड करें');
  useEffect(() => {
    let live = true;
    api
      .get('/club')
      .then((r) => {
        if (live) set(r.data);
      })
      .catch(() => {
        if (live) say(failed);
      });
    return () => {
      live = false;
    };
  }, [failed]);
  async function run(fn) {
    if (busy) return;
    wait(true);
    say('');
    ask(null);
    try {
      await fn();
    } catch {
      say(failed);
    } finally {
      wait(false);
    }
  }
  const save = (body) =>
    run(async () => {
      const r = body ? await api.post('/club', body) : await api.get('/club');
      set(r.data);
      fields({});
      if (body) say(t('Saved|जतन केले|सहेजा गया'));
    });
  const btn = (title, action, active = false, off = false) => (
    <Button title={title} action={action} active={active} disabled={busy || off} />
  );
  const field = (k, label, v = '') => (
    <Box key={k}>
      <Label>{t(label)}</Label>
      <Field value={String(form[k] ?? v)} change={(x) => change(k, x)} placeholder={t(label)} />
    </Box>
  );
  const submit = (title, body) =>
    confirm === title ? (
      <Box row>
        {btn(t('Confirm|खात्री करा|पुष्टि करें') + ' · ' + title, () => save(body), true)}
        {btn(t('Cancel|रद्द|रद्द करें'), () => ask(null))}
      </Box>
    ) : (
      btn(title, () => ask(title), true)
    );
  const header = (
    <Box>
      <Box row>
        {btn(t('Back|मागे|वापस'), back)}
        {btn(t('Refresh|पुन्हा पहा|रीफ्रेश'), () => save())}
      </Box>
      <Label heading>HariOm · {t(sections[tab])}</Label>
      {!!note && <Label warn>{note}</Label>}
    </Box>
  );
  if (!d) return header;
  const a = d.admin,
    w = d.wallet,
    p = d.preferences,
    selected = d.lists[index],
    lines = selected?.items || [],
    sum = lines.reduce((n, x) => n + x.price * x.qty, 0);
  const config = a?.config || {},
    tier = { silver: 'Silver|चांदी|चांदी', gold: 'Gold|सोने|सोना', platinum: 'Platinum|प्लॅटिनम|प्लैटिनम' };
  const add = () =>
    run(async () => {
      await api.post('/shopping/cart', { items: lines });
      cart();
    });
  return (
    <Box>
      {header}
      <Box row>
        {Object.entries(sections).map(([k, label]) =>
          k === 'admin' && !a ? null : (
            <Button
              key={k}
              title={t(label) + (k === 'inbox' ? ' · ' + d.unread : '')}
              active={tab === k}
              disabled={busy}
              action={() => {
                page(k);
                fields({});
                ask(null);
                say('');
              }}
            />
          ),
        )}
      </Box>
      {tab === 'wallet' && (
        <Box>
          <Box card>
            <Label heading>
              {w.balance} {t('points|गुण|अंक')} · {t(tier[w.tier])}
            </Label>
            <Label>
              {w.enabled
                ? t(
                    '1 point = ₹1. Use one code at checkout.|१ गुण = ₹१. एकच कोड वापरा.|१ अंक = ₹१। एक ही कोड लगाएँ।',
                  )
                : t('Rewards paused|बक्षिसे थांबवली आहेत|इनाम अभी बंद हैं')}
            </Label>
            {w.enabled && (
              <Box>
                <Label>
                  {w.rate} / ₹100 · {t('Minimum|किमान|न्यूनतम')} ₹{w.min} · {t('Limit|मर्यादा|सीमा')} ₹{w.cap} /{' '}
                  {w.percent}%
                </Label>
                {field('amount', 'Redeem points|गुण वापरा|अंक भुनाएँ')}
                {submit(t('Get checkout code|कोड मिळवा|कोड लें'), { kind: 'redeem', amount: form.amount })}
                {!!w.coupon && (
                  <Label strong>
                    {w.coupon} · ₹{w.amount} · {t('Valid today|आज वैध|आज मान्य')}
                  </Label>
                )}
              </Box>
            )}
            <Label>
              {t(
                'Show this private code at the counter for points|गुणांसाठी हा खाजगी कोड काउंटरवर दाखवा|अंक के लिए यह निजी कोड काउंटर पर दिखाएँ',
              )}
            </Label>
            <Label strong>{w.member}</Label>
          </Box>
          <Box card>
            <Label strong>
              {t('Invite friends|मित्रांना आमंत्रण|दोस्तों को बुलाएँ')} · {w.invite}
            </Label>
            {btn(t('Share invitation|आमंत्रण पाठवा|निमंत्रण भेजें'), () =>
              run(() => share('HariOm Kirana · ' + w.invite + '\nhttps://hariom-kirana.vercel.app/club')),
            )}
            {w.canRefer && (
              <Box>
                {field(
                  'invite',
                  'Friend’s code before first order|पहिल्या खरेदीपूर्वी मित्राचा कोड|पहली खरीद से पहले मित्र का कोड',
                )}
                {submit(t('Link referral|निमंत्रण स्वीकारा|निमंत्रण स्वीकारें'), {
                  kind: 'invite',
                  code: form.invite,
                })}
              </Box>
            )}
            {w.birthday ? (
              <Label>🎂 {w.birthday}</Label>
            ) : (
              <Box>
                {field(
                  'birthday',
                  'Birthday MM-DD · optional, set once|वाढदिवस MM-DD · ऐच्छिक, एकदाच|जन्मदिन MM-DD · वैकल्पिक, एक बार',
                )}
                {submit(t('Save birthday|वाढदिवस जतन करा|जन्मदिन सहेजें'), {
                  kind: 'birthday',
                  birthday: form.birthday,
                })}
              </Box>
            )}
          </Box>
          <Label strong>{t('Point history|गुणांचा इतिहास|अंक इतिहास')}</Label>
          {w.history.map((x) => (
            <Label key={x.key}>
              {x.date} · {x.label} · {x.points > 0 ? '+' : ''}
              {x.points}
              {x.expiry ? ' → ' + x.expiry : ''}
            </Label>
          ))}
        </Box>
      )}

      {tab === 'planner' && (
        <Box>
          {btn(t('Edit lists · Buy again|यादी बदला · पुन्हा खरेदी|सूची बदलें · फिर खरीदें'), lists)}
          <Box row>
            {d.lists.map((x, i) => (
              <Button
                key={x.name}
                title={x.name}
                active={i === index}
                action={() => {
                  pick(i);
                  fields({});
                  ask(null);
                }}
              />
            ))}
          </Box>
          {selected && (
            <Box card>
              {lines.map((x) => (
                <Label key={x.id} warn={x.stock < x.qty + x.cart}>
                  {x.qty} × {name(x, l)} · {money(x.price * x.qty)}{' '}
                  {x.stock < x.qty + x.cart ? t('Check stock|साठा तपासा|स्टॉक जाँचें') : ''}
                </Label>
              ))}
              <Label heading>{money(sum)}</Label>
              {field('budget', 'Monthly budget ₹|मासिक बजेट ₹|मासिक बजट ₹', selected.budget || '')}
              <Label>
                {t('Remaining|शिल्लक|बाकी')} {money(Number(form.budget ?? selected.budget ?? 0) - sum)}
              </Label>
              {field(
                'day',
                'Monthly reminder day 1–28, 0 off|दर महिन्याची तारीख १–२८, ० बंद|मासिक तारीख १–२८, ० बंद',
                selected.day || 0,
              )}
              <Label>
                {t(
                  'Enable reminders in Inbox. Confirm each order yourself.|सूचना सुरू करा. प्रत्येक खरेदी स्वतः मंजूर करा.|रिमाइंडर चालू करें। हर ऑर्डर खुद मंजूर करें।',
                )}
              </Label>
              {submit(t('Save plan|योजना जतन करा|योजना सहेजें'), {
                kind: 'plan',
                name: selected.name,
                day: form.day ?? selected.day ?? 0,
                budget: form.budget ?? selected.budget ?? 0,
              })}
              {btn(t('Share list|यादी पाठवा|सूची भेजें'), () =>
                run(() =>
                  share(
                    [selected.name, ...lines.map((x) => x.qty + ' × ' + name(x, l)), money(sum)].join('\n'),
                  ),
                ),
              )}
              {btn(
                t('Add list to cart|यादी टोपलीत घाला|सूची कार्ट में डालें'),
                add,
                true,
                !lines.length || lines.some((x) => x.stock < x.qty + x.cart),
              )}
            </Box>
          )}
        </Box>
      )}
      {tab === 'inbox' && (
        <Box>
          <Box card>
            {Object.entries(preferences).map(([k, v]) => (
              <Button
                key={k}
                title={(p[k] ? '✓ ' : '○ ') + t(v)}
                active={!!p[k]}
                disabled={busy}
                action={() => save({ kind: 'preferences', key: k, value: !p[k] })}
              />
            ))}
          </Box>
          {btn(t('Mark all read|सर्व वाचले|सभी पढ़े'), () => save({ kind: 'read', key: 'all' }))}
          {d.messages.map((m) => (
            <Box card key={m.key}>
              <Label strong>
                {m.read ? '' : '● '}
                {m.date} · {t(m.title)}
              </Label>
              <Label>{m.body}</Label>
              {!m.read && btn(t('Mark read|वाचले|पढ़ा'), () => save({ kind: 'read', key: m.key }))}
            </Box>
          ))}
        </Box>
      )}
      {tab === 'admin' && a && (
        <Box>
          {btn(t('Target campaigns|लक्ष्यित ऑफर|लक्षित ऑफ़र'), promos, true)}
          <Box card>
            <Label strong>{t('Reward rules|गुण नियम|इनाम नियम')}</Label>
            {Object.entries(rules).map(([k, label]) => field(k, label, config[k] ?? ''))}
            {submit(t('Save rules|नियम जतन करा|नियम सहेजें'), {
              kind: 'rules',
              version: a.version,
              config: {
                ...config,
                ...Object.fromEntries(Object.keys(rules).map((k) => [k, form[k] ?? config[k]])),
              },
            })}
            {submit(
              config.enabled
                ? t('Pause rewards|बक्षिसे थांबवा|इनाम रोकें')
                : t('Activate rewards|बक्षिसे सुरू करा|इनाम शुरू करें'),
              { kind: 'rules', version: a.version, config: { ...config, enabled: !config.enabled } },
            )}
          </Box>
          <Label strong>{t('Customer insights|ग्राहक माहिती|ग्राहक विवरण')}</Label>
          {field('search', 'Search name|नाव शोधा|नाम खोजें')}
          <Box row>
            {Object.entries(segments).map(([k, v]) => (
              <Button
                key={k}
                title={t(v)}
                active={(form.segment || 'all') === k}
                action={() => change('segment', k)}
              />
            ))}
          </Box>
          {a.customers
            .filter(
              (x) =>
                x.segments.includes(form.segment || 'all') &&
                x.name.toLowerCase().includes((form.search || '').toLowerCase()),
            )
            .map((x) => (
              <Box card key={x.id}>
                <Label strong>
                  {x.name} · #{x.id}
                </Label>
                <Label>
                  {x.count} × {money(x.average)} · {t('Total|एकूण|कुल')} {money(x.total)}
                </Label>
                <Label>
                  {x.last || '—'} · {t('Udhari|उधारी|उधार')} {money(x.due)}
                </Label>
                <Label>{x.top}</Label>
                {btn(t('History|इतिहास|इतिहास'), () => change('show', form.show === x.id ? null : x.id))}
                {form.show === x.id &&
                  x.history.map((h) => (
                    <Label key={h.key}>
                      {h.date} · {h.key} · {money(h.amount)} · {h.items}
                    </Label>
                  ))}
              </Box>
            ))}
        </Box>
      )}
      {!!note && <Label warn>{note}</Label>}
    </Box>
  );
}
