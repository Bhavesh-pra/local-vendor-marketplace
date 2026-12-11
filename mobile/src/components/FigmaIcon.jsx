import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { figmaIcons } from '../figmaIcons';

export function FigmaIcon({ name, style }) {
  const xml = figmaIcons[name];
  if (!xml) return null;
  return <View style={style} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><SvgXml xml={xml} /></View>;
}
