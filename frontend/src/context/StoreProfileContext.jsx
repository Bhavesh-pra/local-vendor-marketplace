import { useCallback, useEffect, useMemo, useState } from 'react';
import axiosInstance from '../lib/axios.js';
import { STORE } from '../config/store.js';
import { StoreProfileContext } from './storeProfileContextStore.js';

let storeProfileRequest = null;

export function StoreProfileProvider({ children }) {
  const [profile, setProfile] = useState(STORE);

  const refresh = useCallback(async () => {
    try {
      if (!storeProfileRequest) {
        storeProfileRequest = axiosInstance.get('/store/profile')
          .then(({ data }) => data)
          .finally(() => { storeProfileRequest = null; });
      }
      const data = await storeProfileRequest;
      setProfile((current) => ({ ...current, ...data }));
      return data;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const value = useMemo(() => ({ profile, setProfile, refresh }), [profile, refresh]);
  return <StoreProfileContext.Provider value={value}>{children}</StoreProfileContext.Provider>;
}
