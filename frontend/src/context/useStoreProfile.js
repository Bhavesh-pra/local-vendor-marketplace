import { useContext } from 'react';
import { StoreProfileContext } from './storeProfileContextStore.js';

export function useStoreProfile() {
  const context = useContext(StoreProfileContext);
  if (!context) throw new Error('useStoreProfile must be used inside StoreProfileProvider');
  return context;
}
