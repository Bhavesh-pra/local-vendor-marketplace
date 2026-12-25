import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, Text } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import Svg, { Path } from 'react-native-svg';
import { api, getError, setSession } from '../api';
import { useLanguage } from '../LanguageContext';
import { Notice } from './UI';

export function GoogleSignIn(props) {
  return Platform.OS === 'android' ? <AndroidGoogleSignIn {...props} /> : null;
}

function AndroidGoogleSignIn({ linking = false, disabled, onVerify }) {
  const { text } = useLanguage();
  const router = useRouter();
  const { google: ticket } = useLocalSearchParams();
  const handled = useRef(null);
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const base = linking ? '/me/google' : '/login/google';
  const key = linking ? 'pendingGoogleLink' : 'pendingGoogleLogin';
  const failure = text('Google द्वारे प्रवेश झाला नाही. पुन्हा प्रयत्न करा.', 'Google sign-in failed. Please try again.');

  useEffect(() => {
    let active = true;
    api.get(base + '/status').then(({ data }) => {
      if (active) setStatus(data);
    }).catch(() => {});
    return () => { active = false; };
  }, [base]);

  // A separate browser can outlive the app process. Recover the verifier
  // from SecureStore when Expo Router receives the return link.
  useEffect(() => {
    if (typeof ticket !== 'string' || handled.current === ticket) return;
    handled.current = ticket;
    async function finish() {
      setBusy(true);
      setError('');
      try {
        const proof = await SecureStore.getItemAsync(key);
        if (!proof) throw new Error();
        await SecureStore.deleteItemAsync(key);
        const { data } = await api.post(base + '/finish', { proof, ticket }, { timeout: 20000 });
        if (linking) {
          setStatus({ enabled: true, linked: true });
          router.replace('/profile');
        } else {
          await setSession(data, data.email);
          router.replace('/(tabs)');
        }
      } catch (err) {
        const step = err.response?.data;
        if (!linking && onVerify && step?.code === 'GOOGLE_VERIFY_ACCOUNT') {
          onVerify(step);
          return;
        }
        setError(getError(err, failure));
      } finally {
        setBusy(false);
      }
    }
    finish();
  }, [base, failure, key, linking, onVerify, router, ticket]);

  async function begin() {
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post(base + '/start', { android: true });
      await SecureStore.setItemAsync(key, data.proof);
      await Linking.openURL(data.url);
    } catch (err) {
      setError(getError(err, failure));
    } finally {
      setBusy(false);
    }
  }

  if (status?.linked) return <Notice>{text('Google खाते जोडले आहे', 'Google account linked')}</Notice>;
  const title = linking ? text('Google खाते जोडा', 'Link Google account') : text('Google ने पुढे जा', 'Continue with Google');
  return <>
    {error && <Notice error>{error}</Notice>}
    {(status?.enabled || busy) && <Pressable accessibilityRole="button" accessibilityLabel={title}
      onPress={begin} disabled={disabled || busy}
      style={({ pressed }) => ({ flexDirection: 'row', gap: 12, alignItems: 'center', justifyContent: 'center',
        minHeight: 48, backgroundColor: pressed ? '#f5f7fa' : '#fff', borderWidth: 1, borderRadius: 10,
        borderColor: '#747775', opacity: disabled || busy ? 0.65 : 1 })}>
      {busy ? <ActivityIndicator /> : <Svg width={20} height={20} viewBox="0 0 24 24">
        <Path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
        <Path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
        <Path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18A10.9 10.9 0 0 0 1 12c0 1.77.43 3.44 1.18 4.93l3.66-2.84z" />
        <Path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" />
      </Svg>}
      <Text style={{ fontSize: 15, fontWeight: '500', color: '#1f1f1f' }}>{title}</Text>
    </Pressable>}
  </>;
}
