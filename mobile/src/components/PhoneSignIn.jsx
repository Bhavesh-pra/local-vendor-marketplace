import { useState } from 'react';
import { Text, View } from 'react-native';
import { api, getError } from '../api';
import { ActionButton, Field, Notice } from './UI';
import { useLanguage } from '../LanguageContext';

export function PhoneSignIn({ linking = false, onSession, googleLink }) {
  const { text } = useLanguage();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const base = linking ? '/me/phone' : '/login/phone';

  async function submit() {
    setBusy(true);
    setMessage('');
    try {
      if (!challenge) {
        const { data } = await api.post(base + '/start', { phone });
        setChallenge(data.challengeId);
        setMessage(text('पात्र क्रमांकावर कोड येईल. ३० सेकंदांनंतर पुन्हा विनंती करा.', 'If eligible, your number will receive a code. Request another after 30 seconds.'));
      } else {
        const { data } = await api.post(base + '/verify', { challengeId: challenge, code, googleLink });
        if (linking) {
          setMessage(text('मोबाइल क्रमांक सत्यापित झाला.', 'Mobile number verified for sign-in.'));
          setChallenge('');
          setCode('');
        } else await onSession(data);
      }
    } catch (error) { setMessage(getError(error)); }
    finally { setBusy(false); }
  }
  return <View style={{ gap: 12 }}>
    <Text>{linking ? text('प्रवेशासाठी मोबाइल क्रमांक जोडा', 'Link a mobile number for sign-in') : text('प्रोफाइलमध्ये सत्यापित केलेला क्रमांक वापरा.', 'Use the number verified in your profile.')}</Text>
    <Field label={text('मोबाइल क्रमांक','Mobile number')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" editable={!busy && !challenge}/>
    {Boolean(challenge) && <Field label={text('एसएमएस कोड','SMS code')} value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="sms-otp" maxLength={10} editable={!busy}/>}
    {Boolean(message) && <Notice>{message}</Notice>}
    <ActionButton title={challenge ? text('कोड तपासा','Verify code') : text('कोड पाठवा','Send code')} loading={busy} disabled={!phone || (!!challenge && !code)} onPress={submit}/>
    {Boolean(challenge) && <ActionButton secondary disabled={busy} title={text('क्रमांक बदला किंवा पुन्हा कोड मागवा','Change number or request another code')} onPress={() => {setChallenge(''); setCode(''); setMessage('');}}/>}
  </View>;
}
