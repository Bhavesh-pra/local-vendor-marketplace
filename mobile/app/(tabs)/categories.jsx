import { useLocalSearchParams } from 'expo-router';
import { Storefront } from '../../src/components/Storefront';

export default function Categories() {
  const {category} = useLocalSearchParams();
  return <Storefront mode="categories" key={category} initialCategory={typeof category==='string' ? category : 'all'}/>;
}
