import { useState } from 'react';
import { useLanguage } from '../context/useLanguage.js';
import api from '../lib/axios.js';
import { InputField } from './ui/InputField/index.jsx';
import './PhoneSignIn.css';
import { Button } from './ui/Button/index.jsx';

export function PhoneSignIn({ linking = false, onSession, googleLink }) {
  const { t } = useLanguage();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const base = linking ? '/me/phone' : '/login/phone';

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      if (!challenge) {
        const { data } = await api.post(base + '/start', { phone });
        setChallenge(data.challengeId);
        setMessage(t('otpSent'));
      } else {
        const { data } = await api.post(base + '/verify', { challengeId: challenge, code, googleLink });
        if (linking) {
          setMessage(t('otpLinked'));
          setChallenge('');
          setCode('');
        } else onSession(data);
      }
    } catch (error) {
      setMessage(error.response?.data?.error || 'Unable to verify your number. Please try again.');
    } finally { setBusy(false); }
  }
  return <form className="phone-sign-in" onSubmit={submit}>
    {linking ? <h2>{t('otpLink')}</h2> : <p>{t('otpHint')}</p>}
    <InputField id="otp-phone" label={t('otpPhone')} type="tel" autoComplete="tel" placeholder="+91" required value={phone}
      disabled={busy || Boolean(challenge)} onChange={e => setPhone(e.target.value)} />
    {challenge && <InputField id="otp-code" label={t('otpCode')} inputMode="numeric" autoComplete="one-time-code"
      required value={code} disabled={busy} onChange={e => setCode(e.target.value)} />}
    {message && <p role="status">{message}</p>}
    <Button type="submit" loading={busy}>{challenge ? t('otpVerify') : t('otpSend')}</Button>
    {challenge && <button type="button" disabled={busy} onClick={() => { setChallenge(''); setCode(''); setMessage(''); }}>{t('otpRetry')}</button>}
  </form>;
}
