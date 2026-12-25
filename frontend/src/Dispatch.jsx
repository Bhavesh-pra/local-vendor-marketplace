import { useState, useEffect, useCallback, useRef } from 'react';
import { Box, Button, Label, Field } from './shoppingUI';
import { api, Camera, uuid, pdf, download, openLink } from './dispatchKit';
const tabs = {
  orders: 'Orders|ऑर्डर|ऑर्डर',
  jobs: 'My deliveries|माझी वितरणे|मेरी डिलीवरी',
  routes: 'Delivery settings|वितरण सेटिंग|डिलीवरी सेटिंग',
  cash: 'Daily closing|दैनिक हिशेब|दैनिक हिसाब',
  reviews: 'Feedback|अभिप्राय|प्रतिक्रिया',
};
const states = {
  pending: 'Placed|नोंदली|दर्ज',
  confirmed: 'Confirmed|मंजूर|पुष्टि',
  packed: 'Packed|पॅक केले|पैक किया',
  ready_for_pickup: 'Ready for pickup|घेण्यासाठी तयार|लेने के लिए तैयार',
  out_for_delivery: 'On the way|वाटेत|रास्ते में',
  completed: 'Completed|पूर्ण|पूरा',
  cancelled: 'Cancelled|रद्द|रद्द',
  returned: 'Returned|परत|वापस',
  failed: 'Delivery failed|वितरण अयशस्वी|डिलीवरी असफल',
  rescheduled: 'Rescheduled|वेळ बदलली|समय बदला',
  open: 'Open|खुले|खुला',
  resolved: 'Resolved|निकाली|हल हुआ',
  delay: 'Delayed|उशीर|देरी',
  change: 'Change requested|बदल विनंती|बदलाव अनुरोध',
  approved: 'Approved|मंजूर|स्वीकृत',
  rejected: 'Rejected|नाकारले|अस्वीकृत',
  assigned: 'Assigned|नेमले|सौंपा',
  replacement: 'Replacement|बदली|बदलना',
  refund: 'Refund|परतावा|रिफंड',
  credit: 'Store credit|दुकान जमा|स्टोर क्रेडिट',
  wait: 'Wait for stock|मालाची प्रतीक्षा|स्टॉक की प्रतीक्षा',
  remove: 'Remove|काढा|हटाएँ',
};
const issues = {
  missing: 'Missing item|वस्तू कमी|सामान कम',
  wrong: 'Wrong item|चुकीची वस्तू|गलत सामान',
  damage: 'Damaged|खराब|क्षतिग्रस्त',
  expiry: 'Expired|मुदत संपली|एक्सपायर',
  quality: 'Quality|गुणवत्ता|गुणवत्ता',
  payment: 'Payment|पैसे|भुगतान',
  delivery: 'Delivery|वितरण|डिलीवरी',
};
const metrics = {
  sent: 'Dispatched|पाठवले|भेजे',
  completed: states.completed,
  failed: states.failed,
  rescheduled: states.rescheduled,
  expected: 'COD expected|अपेक्षित रोख|अपेक्षित नकद',
  collected: 'Cash collected|रोख वसूल|नकद मिला',
  upi: 'UPI verified|UPI तपासले|UPI सत्यापित',
  due: 'Outstanding|बाकी|बाकी',
  expenses: 'Expenses|खर्च|खर्च',
  difference: 'Cash discrepancy|रोख फरक|नकद अंतर',
};
const money = (x) => '₹' + Number(x || 0).toFixed(2);
const page = (text) =>
  '<meta charset="utf-8"><div style="font:16px/1.7 sans-serif;white-space:pre-wrap;overflow-wrap:anywhere">' +
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
  '</div>';
export function Dispatch({ language: l, back }) {
  const t = (s) => s?.split('|')[l === 'mr' ? 1 : l === 'hi' ? 2 : 0] || s?.split('|')[0] || '';
  const status = (k) => t(states[k] || issues[k] || k);
  const [d, set] = useState(null),
    [tab, view] = useState('orders'),
    [active, select] = useState(null),
    [f, form] = useState({}),
    [note, say] = useState(''),
    [busy, wait] = useState(false),
    [pending, ask] = useState(null),
    [day, date] = useState(''),
    [code, show] = useState(null),
    [batch, group] = useState([]);
  const lock = useRef(false);
  const fail = t('Check details and refresh|माहिती तपासा व पुन्हा पहा|जानकारी जाँचें और फिर देखें');
  const load = useCallback(
    async (signal) => {
      try {
        const r = await api.get('/care', { params: { day: day || undefined }, signal });
        if (!signal?.aborted) set(r.data);
      } catch (e) {
        if (!signal?.aborted) {
          if ([401, 403].includes(e.response?.status)) set(null);
          say(fail);
        }
      }
    },
    [day, fail],
  );
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  const reset = () => {
    form({});
    ask(null);
    say('');
    show(null);
  };
  const field = (k, title, def = '') => (
    <Box key={k}>
      <Label>{t(title)}</Label>
      <Field
        maxLength={180}
        placeholder={t(title)}
        value={String(f[k] ?? def ?? '')}
        change={(v) => {
          form((x) => ({ ...x, [k]: v }));
          ask(null);
        }}
      />
    </Box>
  );
  const btn = (title, action, on = false, off = false, key = title) => (
    <Button key={key} title={title} action={action} active={on} disabled={busy || off} />
  );
  const run = async (fn) => {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    say('');
    try {
      await fn();
    } catch (e) {
      say(t(e.response?.data?.error) || fail);
    } finally {
      wait(false);
      lock.current = false;
    }
  };
  const submit = (title, body, off = false) => {
    const key = JSON.stringify(body);
    return pending?.key === key ? (
      <Box row key={key}>
        {btn(
          t('Confirm|मंजूर करा|पुष्टि करें') + ' · ' + title,
          () =>
            run(async () => {
              const r = await api.post('/care', { ...body, token: pending.token });
              reset();
              if (r.data.code) show({ id: body.id, pin: r.data.code });
              say(t('Saved|जतन केले|सहेजा गया'));
              await load();
            }),
          true,
          off,
        )}
        {btn(t('Cancel|रद्द|रद्द करें'), () => ask(null))}
      </Box>
    ) : (
      btn(title, () => ask({ key, token: uuid() }), false, off, key)
    );
  };
  const header = (
    <Box>
      <Box row>
        {btn(t('Back|मागे|वापस'), back)}
        {btn(t('Refresh|पुन्हा पहा|रीफ्रेश'), () =>
          run(async () => {
            reset();
            await load();
          }),
        )}
      </Box>
      <Label heading>{t('Orders & help|ऑर्डर व मदत|ऑर्डर और मदद')}</Label>
      {!!note && <Label warn>{note}</Label>}
    </Box>
  );
  if (!d) return header;
  const admin = d.admin,
    job = tab === 'jobs',
    orders = (job ? d.jobs : d.orders) || [],
    o = orders.find((x) => x.id === active);
  const op = (label, kind, extra = {}, off = false) =>
    submit(t(label), { kind, id: o.id, version: o.version, ...extra }, off);
  const choose = (k, options) => (
    <Box row>
      {Object.entries(options).map(([v, s]) =>
        btn(
          t(s),
          () => {
            form({ ...f, [k]: v });
            ask(null);
          },
          f[k] === v,
          false,
          v,
        ),
      )}
    </Box>
  );
  const title = (x) => (x[l] || x.name) + ' ' + (x.size || '');
  const slip = (x) =>
    [
      'HariOm Kirana · #' + x.number,
      x.date + ' · ' + status(x.status),
      ...x.items.map(
        (i) => (x.checked.includes(i.id) ? '✓ ' : '□ ') + i.qty + ' × ' + title(i) + '  ' + money(i.total),
      ),
      t('Delivery|वितरण|डिलीवरी') + ' ' + money(x.shipping),
      t('Discount|सवलत|छूट') + ' ' + money(x.discount),
      t('Total|एकूण|कुल') + ' ' + money(x.total) + ' · ' + x.payment,
    ].join('\n');
  const pack = admin && !job && o?.status === 'confirmed',
    owned = o?.mine && !job;
  const line = o?.items.find((i) => i.id === f.line);
  const rating = (key, label) => (
    <Box>
      <Label>{t(label)}</Label>
      <Box row>
        {[1, 2, 3, 4, 5].map((n) =>
          btn(
            n + ' ★',
            () => {
              form({ ...f, [key]: n });
              ask(null);
            },
            f[key] === n,
          ),
        )}
      </Box>
    </Box>
  );
  const area = d.areas?.find((x) => x.id === f.area);
  const totals = Object.entries(d.summary || {}).map(
    ([k, v]) =>
      t(metrics[k]) +
      '   ' +
      (typeof v === 'number' && ['sent', 'completed', 'failed', 'rescheduled'].includes(k) ? v : money(v)),
  );
  const cashReport = [
    'HariOm Kirana · ' + d.day,
    ...totals,
    ...(d.settlements || []).map(
      (x) => x.name + ' · ' + money(x.cash) + ' / ' + money(x.received) + ' · ' + (x.note || ''),
    ),
  ].join('\n');
  return (
    <Box>
      {header}
      <Box row>
        {Object.entries(tabs)
          .filter(([k]) => k === 'orders' || (k === 'jobs' ? d.driver : admin))
          .map(([k, s]) =>
            btn(
              t(s),
              () => {
                reset();
                select(null);
                view(k);
              },
              tab === k,
            ),
          )}
      </Box>
      {['orders', 'jobs'].includes(tab) && (
        <Box>
          {!o ? (
            <Box>
              {field('q', 'Find order|ऑर्डर शोधा|ऑर्डर खोजें')}
              {admin &&
                !job &&
                batch.length > 0 &&
                btn(t('Packing slips PDF|पॅकिंग यादी PDF|पैकिंग सूची PDF') + ' · ' + batch.length, () =>
                  run(() =>
                    pdf(
                      page(
                        orders
                          .filter((x) => batch.includes(x.id))
                          .map(slip)
                          .join('\n\n'),
                      ),
                    ),
                  ),
                )}
              {orders.length === 0 && <Label>{t('No orders|ऑर्डर नाहीत|कोई ऑर्डर नहीं')}</Label>}
              {orders
                .filter((x) =>
                  (x.number + ' ' + (x.customer || '')).toLowerCase().includes((f.q || '').toLowerCase()),
                )
                .map((x) => (
                  <Box card key={x.id}>
                    {btn(
                      '#' +
                        x.number +
                        ' · ' +
                        status(x.failed ? 'failed' : x.status) +
                        ' · ' +
                        money(x.total),
                      () => {
                        select(x.id);
                        reset();
                      },
                    )}
                    <Label>
                      {x.date} · {x.slot} {x.customer || ''}
                    </Label>
                    {!!x.attention && <Label warn>{t('Action needed|कृती आवश्यक|कार्रवाई आवश्यक')}</Label>}
                    {admin &&
                      !job &&
                      x.status === 'confirmed' &&
                      btn((batch.includes(x.id) ? '✓ ' : '+ ') + t('Packing batch|पॅकिंग गट|पैकिंग समूह'), () =>
                        group(batch.includes(x.id) ? batch.filter((n) => n !== x.id) : [...batch, x.id]),
                      )}
                  </Box>
                ))}
            </Box>
          ) : (
            <Box>
              {btn(t('All orders|सर्व ऑर्डर|सभी ऑर्डर'), () => {
                reset();
                select(null);
              })}
              <Box card>
                <Label heading>
                  #{o.number} · {money(o.total)}
                </Label>
                <Label strong>
                  {status(o.failed ? 'failed' : o.status)} · {o.slot}
                </Label>
                <Label>
                  {o.payment} · {o.mode}
                </Label>
                {!!o.customer && (
                  <Label>
                    {o.customer} · {o.address}
                  </Label>
                )}
                {!!o.partner && (
                  <Label>
                    {t('Partner|वितरक|डिलीवरी साथी')} · {o.partner}
                  </Label>
                )}
                <Box row>
                  {!!o.phone &&
                    btn(t('Call|फोन|कॉल'), () =>
                      run(() => openLink('tel:' + o.phone.replace(/[^0-9+]/g, ''))),
                    )}
                  {!!o.address &&
                    btn('Google Maps', () =>
                      run(() =>
                        openLink(
                          'https://www.google.com/maps/dir/?api=1&destination=' +
                            encodeURIComponent(o.address),
                        ),
                      ),
                    )}
                </Box>
                {o.timeline?.map((x, i) => (
                  <Label key={i}>
                    ✓ {x.at} · {status(x.state)} {x.note}
                  </Label>
                ))}
                {o.items.map((i) => (
                  <Box key={i.id}>
                    <Label strong>
                      {i.qty} × {title(i)} · {money(i.total)}
                    </Label>
                    {pack && (
                      <Box row>
                        {op((o.checked.includes(i.id) ? '✓ ' : '□ ') + t('Packed|पॅक केले|पैक किया'), 'check', {
                          line: i.id,
                        })}
                        {btn(
                          t('Change|बदला|बदलें'),
                          () => {
                            reset();
                            form({ line: i.id, qty: i.qty });
                          },
                          f.line === i.id,
                        )}
                      </Box>
                    )}
                    {owned && o.status === 'completed' && !i.review && (
                      <Box>
                        {rating('star' + i.id, 'Product|उत्पादन|उत्पाद')}
                        {field('comment' + i.id, 'Review|अभिप्राय|समीक्षा')}
                        {op('Submit review|अभिप्राय द्या|समीक्षा भेजें', 'product', {
                          line: i.id,
                          rating: f['star' + i.id],
                          note: f['comment' + i.id],
                        })}
                      </Box>
                    )}
                    {!!i.reply && <Label>HariOm · {i.reply}</Label>}
                  </Box>
                ))}
                {!job && btn(t('Receipt PDF|पावती PDF|रसीद PDF'), () => run(() => pdf(page(slip(o)))))}
              </Box>
              {o.proposal && (
                <Box card>
                  <Label strong>{t('Proposed change|सुचवलेला बदल|प्रस्तावित बदलाव')}</Label>
                  <Label>
                    {o.proposal.text} · {money(o.total)} → {money(o.proposal.total)}
                  </Label>
                  {owned && op('Accept updated bill|नवीन बिल मान्य|नया बिल मंजूर', 'accept')}
                  {(owned || admin) && op('Decline|नकार|अस्वीकार', 'decline')}
                </Box>
              )}
              {pack && !o.proposal && (
                <Box card>
                  <Camera
                    scan={(v) => {
                      const i = o.items.find((x) => x.barcode && x.barcode === v);
                      if (!i || o.checked.includes(i.id)) {
                        say(t('Unknown or checked|अज्ञात किंवा तपासले|अनजान या जाँचा गया'));
                        return;
                      }
                      ask({
                        key: JSON.stringify({ kind: 'check', id: o.id, version: o.version, line: i.id }),
                        token: uuid(),
                      });
                      say(title(i) + ' × ' + i.qty + ' · ' + t('Confirm above|वर मंजूर करा|ऊपर पुष्टि करें'));
                    }}
                  />
                  {line && (
                    <Box>
                      <Label strong>{title(line)}</Label>
                      {field('qty', 'New quantity · 0 remove|नवीन प्रमाण · ० काढा|नई मात्रा · ० हटाएँ')}
                      {field('find', 'Replacement pack|पर्यायी पॅक|वैकल्पिक पैक')}
                      <Box row>
                        {d.packs
                          .filter((x) =>
                            title(x)
                              .toLowerCase()
                              .includes((f.find || '').toLowerCase()),
                          )
                          .slice(0, 8)
                          .map((x) =>
                            btn(
                              title(x) + ' · ' + money(x.price),
                              () => {
                                form({ ...f, variant: x.id });
                                ask(null);
                              },
                              x.id === (f.variant || line.variant),
                              false,
                              x.id,
                            ),
                          )}
                      </Box>
                      {op('Send proposal|बदल पाठवा|प्रस्ताव भेजें', 'propose', {
                        line: line.id,
                        variant: f.variant || line.variant,
                        qty: f.qty,
                      })}
                      {op('Wait for stock|मालाची प्रतीक्षा|स्टॉक की प्रतीक्षा', 'wait', { line: line.id })}
                    </Box>
                  )}
                  {op(
                    'Finish packing|पॅकिंग पूर्ण|पैकिंग पूरी',
                    'packed',
                    {},
                    o.items.some((i) => !o.checked.includes(i.id)),
                  )}
                </Box>
              )}
              {admin && !job && !o.proposal && (
                <Box>
                  {o.status === 'pending' && op('Confirm order|ऑर्डर मंजूर|ऑर्डर मंजूर', 'confirmed')}
                  {o.mode === 'pickup' &&
                    o.status === 'packed' &&
                    op(states.ready_for_pickup, 'ready_for_pickup')}
                  {o.mode === 'pickup' &&
                    o.status === 'ready_for_pickup' &&
                    op('Handed over · payment checked|पैसे तपासून दिले|भुगतान जाँचकर दिया', 'pickup')}
                  {o.mode === 'delivery' && ['packed', 'out_for_delivery'].includes(o.status) && (
                    <Box card>
                      <Label strong>{t('Assign partner|वितरक निवडा|साथी चुनें')}</Label>
                      {d.partners
                        .filter((x) => x.enabled)
                        .map((x) => op(x.name + ' #' + x.id, 'assign', { driver: x.id }))}
                      {field('note', 'Delay reason and ETA|उशीर व वेळ|देरी और समय')}
                      {op('Notify delay|उशीर कळवा|देरी बताएँ', 'delay', { note: f.note })}
                      {o.upi && op('I verified UPI|UPI तपासले|UPI जाँचा', 'verify', { ref: o.upi })}
                      {!!o.upi && (
                        <Label>
                          UPI · {o.upi} · {money(o.total)}
                        </Label>
                      )}
                      {o.upi && op('Reject reference|संदर्भ नकार|संदर्भ अस्वीकार', 'rejectUpi')}
                    </Box>
                  )}
                </Box>
              )}
              {o.mode === 'delivery' &&
                !job &&
                (admin || owned) &&
                ['pending', 'confirmed', 'packed', 'out_for_delivery'].includes(o.status) &&
                !o.proposal &&
                (o.status !== 'out_for_delivery' || o.failed) && (
                  <Box card>
                    <Label strong>{t('Reschedule|वेळ बदला|समय बदलें')}</Label>
                    {d.runs
                      .filter((x) => x.available)
                      .map((x) =>
                        op(x.date + ' · ' + x.time, 'reschedule', { run: x.delivery_run_id, date: x.date }),
                      )}
                  </Box>
                )}
              {owned && o.status === 'out_for_delivery' && !o.failed && (
                <Box card>
                  <Label>
                    {t(
                      'Only share at handover. Valid 15 minutes.|वस्तू मिळाल्यावरच सांगा. १५ मिनिटे वैध.|सामान मिलने पर ही बताएँ। १५ मिनट मान्य।',
                    )}
                  </Label>
                  {op('Get delivery code|वितरण कोड मिळवा|डिलीवरी कोड लें', 'issue')}
                  {code?.id === o.id && <Label heading>{code.pin}</Label>}
                </Box>
              )}
              {job && o.status === 'packed' && op('Picked up|माल घेतला|सामान लिया', 'collect')}
              {job && o.status === 'out_for_delivery' && !o.failed && (
                <Box card>
                  {o.cash && (
                    <Box>
                      <Label strong>
                        {t('To collect|घेणे|लेना है')} {money(o.total)}
                      </Label>
                      {field('ref', 'UPI reference|UPI संदर्भ|UPI संदर्भ')}
                      {op('Request UPI check|UPI तपासणी|UPI जाँच', 'upi', { ref: f.ref }, !!o.upi)}
                      {!!o.upi && <Label>{t('Awaiting owner|मालकाची प्रतीक्षा|मालिक की प्रतीक्षा')}</Label>}
                    </Box>
                  )}
                  {field('pin', 'Delivery code|वितरण कोड|डिलीवरी कोड')}
                  {op(
                    o.cash ? 'Cash received & delivered|रोख घेऊन दिले|नकद लेकर दिया' : 'Delivered|वितरित|पहुँचाया',
                    'deliver',
                    { pin: f.pin, amount: o.cash ? o.total : 0 },
                    !!o.upi || !f.pin,
                  )}
                  {field('reason', 'Failure reason|अपयशाचे कारण|असफलता कारण')}
                  {op('Report failed delivery|वितरण अयशस्वी|डिलीवरी असफल', 'fail', { note: f.reason })}
                </Box>
              )}

              {owned && o.status === 'completed' && !o.feedback && (
                <Box card>
                  {o.mode === 'delivery' && rating('delivery', 'Delivery rating|वितरण गुण|डिलीवरी रेटिंग')}
                  {rating('service', 'Store service|दुकान सेवा|दुकान सेवा')}
                  {field('feedback', 'Feedback|अभिप्राय|प्रतिक्रिया')}
                  {op('Send rating|गुण पाठवा|रेटिंग भेजें', 'rate', {
                    service: f.service,
                    delivery: f.delivery,
                    note: f.feedback,
                  })}
                </Box>
              )}
              {!!o.feedback && !job && (
                <Label>
                  ★ {o.feedback.service} {o.feedback.reply}
                </Label>
              )}
              {!job && (
                <Box card>
                  <Label heading>{t('Help & support|मदत|सहायता')}</Label>
                  {owned && (
                    <Box>
                      {choose('issue', issues)}
                      {field('details', 'Describe issue|समस्या लिहा|समस्या लिखें')}
                      {op(
                        'Open ticket|तक्रार करा|शिकायत करें',
                        'ticket',
                        { issue: f.issue, note: f.details },
                        !f.issue || !f.details,
                      )}
                    </Box>
                  )}
                  {o.tickets.map((x) => (
                    <Box card key={x.id}>
                      <Label strong>
                        #{x.id} · {status(x.issue)} · {status(x.state)}
                      </Label>
                      {x.log.map((m, i) => (
                        <Label key={i}>
                          {m.at} {m.by} · {status(m.kind)} {m.note} {m.amount ? money(m.amount) : ''}
                        </Label>
                      ))}
                      {x.state !== 'resolved' && (
                        <Box>
                          {field('reply' + x.id, 'Reply / resolution|उत्तर / निकाल|उत्तर / समाधान')}
                          {op('Reply|उत्तर|उत्तर दें', 'reply', { ticket: x.id, note: f['reply' + x.id] })}
                          {admin && (
                            <Box>
                              {choose('result' + x.id, {
                                resolved: 'Close|बंद|बंद',
                                replacement: states.replacement,
                                refund: states.refund,
                                credit: states.credit,
                              })}
                              {['refund', 'credit'].includes(f['result' + x.id]) &&
                                field('amount' + x.id, 'Amount ₹|रक्कम ₹|राशि ₹')}
                              {f['result' + x.id] === 'refund' &&
                                field(
                                  'ref' + x.id,
                                  'Refund already paid · reference|दिलेला परतावा संदर्भ|दिया रिफंड संदर्भ',
                                )}
                              {op(
                                'Approve resolution|निकाल मंजूर|समाधान मंजूर',
                                'resolve',
                                {
                                  ticket: x.id,
                                  result: f['result' + x.id],
                                  note: f['reply' + x.id],
                                  amount: f['amount' + x.id],
                                  ref: f['ref' + x.id],
                                },
                                !f['result' + x.id],
                              )}
                            </Box>
                          )}
                        </Box>
                      )}
                    </Box>
                  ))}
                </Box>
              )}
            </Box>
          )}
        </Box>
      )}
      {tab === 'routes' && admin && (
        <Box>
          <Box card>
            <Label strong>{t('Delivery partners|वितरक|डिलीवरी साथी')}</Label>
            {field('person', 'Find account|खाते शोधा|खाता खोजें')}
            {d.partners
              .filter((x) => x.enabled || (f.person && x.name.toLowerCase().includes(f.person.toLowerCase())))
              .slice(0, 40)
              .map((x) =>
                submit(
                  (x.enabled ? t('Disable|बंद|बंद') : t('Enable|सुरू|सक्रिय')) + ' · ' + x.name + ' #' + x.id,
                  { kind: 'partner', user: x.id, on: !x.enabled },
                ),
              )}
          </Box>
          <Box card>
            {submit(
              d.rules.paused
                ? t('Resume delivery|वितरण सुरू|डिलीवरी शुरू')
                : t('Pause delivery|वितरण बंद|डिलीवरी रोकें'),
              { kind: 'pause', on: !d.rules.paused },
            )}
            {field('holiday', 'Store holiday YYYY-MM-DD|दुकान सुट्टी YYYY-MM-DD|दुकान छुट्टी YYYY-MM-DD')}
            {submit(t('Add holiday|सुट्टी जोडा|छुट्टी जोड़ें'), { kind: 'holiday', date: f.holiday, on: true })}
            {d.rules.holidays.map((x) => submit('− ' + x, { kind: 'holiday', date: x, on: false }))}
          </Box>
          <Box card>
            <Label strong>{t('Capacity per run|फेरीची क्षमता|प्रति फेरी क्षमता')}</Label>
            {d.slots.map((x) => (
              <Box key={x.id}>
                {field('max' + x.id, x.time + ' · ' + t('0 unlimited|० अमर्याद|० असीमित'), x.max || 0)}
                {submit(t('Save|जतन|सहेजें') + ' ' + x.time, {
                  kind: 'capacity',
                  run: x.id,
                  max: f['max' + x.id] ?? x.max ?? 0,
                })}
              </Box>
            ))}
          </Box>
          <Box card>
            <Label strong>{t('Delivery areas|वितरण क्षेत्रे|डिलीवरी क्षेत्र')}</Label>
            <Box row>
              {d.areas.map((x) =>
                btn(
                  x.name + ' ' + x.pin,
                  () => {
                    reset();
                    form({ area: x.id });
                  },
                  area === x,
                  false,
                  x.id,
                ),
              )}
              {btn('+', reset)}
            </Box>
            {field('name', 'Village|गाव|गाँव', area?.name)}
            {field('zip', 'PIN|पिन|पिन', area?.pin)}
            {field('km', 'km', area?.km)}
            {field('min', 'Minimum ₹|किमान ₹|न्यूनतम ₹', area?.min ?? 0)}
            {field('fee', 'Fixed fee ₹|शुल्क ₹|शुल्क ₹', area?.fee)}
            {field('free', 'Free above ₹|मोफत मर्यादा ₹|मुफ्त सीमा ₹', area?.free)}
            {submit(t('Save area|क्षेत्र जतन|क्षेत्र सहेजें'), {
              kind: 'area',
              area: area?.id,
              name: f.name ?? area?.name,
              pin: f.zip ?? area?.pin,
              km: f.km ?? area?.km,
              min: f.min ?? area?.min ?? 0,
              fee: f.fee ?? area?.fee,
              free: f.free ?? area?.free,
            })}
            {area &&
              submit(area.enabled ? t('Disable|बंद|बंद') : t('Enable|सुरू|सक्रिय'), {
                kind: 'zone',
                area: area.id,
                on: !area.enabled,
              })}
          </Box>
        </Box>
      )}
      {tab === 'cash' && admin && (
        <Box>
          {field('day', 'Date YYYY-MM-DD|तारीख YYYY-MM-DD|दिनांक YYYY-MM-DD', d.day)}
          {btn(t('Load day|दिवस पहा|दिन देखें'), () => {
            date(f.day || d.day);
            reset();
          })}
          <Box card>
            {totals.map((x) => (
              <Label strong key={x}>
                {x}
              </Label>
            ))}
          </Box>
          {btn('PDF', () => run(() => pdf(page(cashReport))))}
          {btn('Excel', () =>
            run(async () =>
              download(
                (await api.get('/care/report', { params: { day: d.day } })).data.file,
                'Dispatch-' + d.day,
              ),
            ),
          )}
          {field('cost', 'Delivery expense ₹|वितरण खर्च ₹|डिलीवरी खर्च ₹')}
          {field('memo', 'Reference|संदर्भ|संदर्भ')}
          {submit(t('Record expense|खर्च नोंदवा|खर्च दर्ज करें'), {
            kind: 'expense',
            day: d.day,
            amount: f.cost,
            note: f.memo,
          })}
          {d.settlements.map((x) => (
            <Box key={x.id} card>
              <Label strong>
                {x.name} · {money(x.cash)} · UPI {money(x.upi)}
              </Label>
              <Label>{x.orders}</Label>
              {field('received' + x.id, 'Cash handed in ₹|रोख जमा ₹|नकद जमा ₹', x.received)}
              {field('reason' + x.id, 'Investigation note|तपास नोंद|जाँच विवरण', x.note)}
              {submit(t('Approve settlement|हिशेब मंजूर|हिसाब मंजूर'), {
                kind: 'settle',
                day: d.day,
                driver: x.id,
                expected: x.cash,
                received: f['received' + x.id] ?? x.received,
                note: f['reason' + x.id] ?? x.note,
              })}
            </Box>
          ))}
        </Box>
      )}
      {tab === 'reviews' && admin && (
        <Box>
          <Label heading>
            ★ {d.ratings.service} · {t(issues.delivery)} {d.ratings.delivery}
          </Label>
          {d.reviews.map((x) => (
            <Box key={x.key} card>
              <Label strong>
                {x.name} · ★ {x.score}
              </Label>
              <Label>{x.comment}</Label>
              {field('reply' + x.key, 'Owner response|मालकाचे उत्तर|मालिक का जवाब', x.reply)}
              {submit(t('Save response|उत्तर जतन|उत्तर सहेजें'), {
                kind: 'respond',
                key: x.key,
                note: f['reply' + x.key],
              })}
              {submit(x.hidden ? t('Publish|प्रकाशित|प्रकाशित') : t('Hide|लपवा|छिपाएँ'), {
                kind: 'moderate',
                key: x.key,
                hide: !x.hidden,
              })}
            </Box>
          ))}
        </Box>
      )}
      {!!note && <Label warn>{note}</Label>}
    </Box>
  );
}
