import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import { publishSession } from './sessionEvents';

const baseURL = process.env.EXPO_PUBLIC_API_URL;
if (!baseURL) console.warn('EXPO_PUBLIC_API_URL is not configured. Set it to the shared HariOm backend API URL.');

export const api = axios.create({ baseURL, timeout: 12000, headers: { Accept: 'application/json' } });
api.interceptors.request.use(async (config) => {
  const token = await SecureStore.getItemAsync('sessionToken');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export async function setSession(data, email) {
  await SecureStore.setItemAsync('sessionToken', data.jwtToken);
  if (data.refreshToken) await SecureStore.setItemAsync('refreshToken', data.refreshToken);
  const user={ userId: data.userId, username: data.username, role: data.role, email };
  await SecureStore.setItemAsync('user', JSON.stringify(user));
  publishSession(user);
}
export async function clearSession() {
  await SecureStore.deleteItemAsync('sessionToken');
  await SecureStore.deleteItemAsync('refreshToken');
  await SecureStore.deleteItemAsync('user');
  publishSession(null);
}
export async function getSession() {
  try {
    const raw = await SecureStore.getItemAsync('user');
    if (!raw) return null;
    const user = JSON.parse(raw);
    if (!user || typeof user !== 'object' || !user.userId || !user.role) {
      await clearSession();
      return null;
    }
    return user;
  } catch {
    try { await clearSession(); } catch { /* SecureStore may itself be unavailable. */ }
    return null;
  }
}
export function getError(error, fallback = 'काहीतरी चुकले. पुन्हा प्रयत्न करा.') {
  if (!error?.response && error?.code === 'ECONNABORTED') return 'नेटवर्क प्रतिसाद देत नाही. पुन्हा प्रयत्न करा.';
  return error?.response?.data?.message || error?.response?.data?.error || fallback;
}
let refreshPromise;
api.interceptors.response.use((response)=>response,async(error)=>{
  const original=error.config;
  if(error.response?.status!==401||!original||original._retry||original.url?.includes('/refresh')||original.url?.includes('/login'))throw error;
  original._retry=true;
  try {
    refreshPromise ||= SecureStore.getItemAsync('refreshToken').then(async(token)=>{
      if(!token)throw error;
      const {data}=await axios.post(`${baseURL}/refresh`,{refreshToken:token},{timeout:12000});
      await setSession(data,(await getSession())?.email);
      return data.jwtToken;
    }).finally(()=>{refreshPromise=null;});
    const token=await refreshPromise;
    original.headers.Authorization=`Bearer ${token}`;
    return api(original);
  } catch(refreshError) { await clearSession(); throw refreshError; }
});
