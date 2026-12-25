import { useLocalSearchParams } from 'expo-router';
import { Storefront } from '../src/components/Storefront';

export default function Search() {
  const {q} = useLocalSearchParams();
  return <Storefront mode="search" key={q} initialQuery={typeof q==='string'?q:''}/>;
}
