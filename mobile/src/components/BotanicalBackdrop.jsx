import { useEffect, useRef } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

const LEAVES = [
  { id: 1, left: '10%', size: 18, color: '#4E8B62', opacity: 0.18, duration: 14000, delay: 0, sway: 16 },
  { id: 2, left: '36%', size: 15, color: '#A3D977', opacity: 0.25, duration: 17000, delay: 3200, sway: -14 },
  { id: 3, left: '66%', size: 17, color: '#4E8B62', opacity: 0.16, duration: 15500, delay: 6500, sway: 18 },
  { id: 4, left: '86%', size: 14, color: '#A3D977', opacity: 0.22, duration: 18500, delay: 1800, sway: -12 },
];

function FallingLeaf({ left, size, color, opacity, duration, delay, sway }) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let mounted = true;
    const timer = setTimeout(() => {
      if (!mounted) return;
      Animated.loop(
        Animated.timing(progress, {
          toValue: 1,
          duration,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      ).start();
    }, delay);

    return () => {
      mounted = false;
      clearTimeout(timer);
      progress.stopAnimation();
    };
  }, [delay, duration, progress]);

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-30, SCREEN_HEIGHT + 30],
  });

  const translateX = progress.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [0, sway, -sway * 0.6, sway * 0.7, 0],
  });

  const rotate = progress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: ['0deg', '28deg', '-14deg'],
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.leaf,
        {
          left,
          opacity,
          transform: [{ translateY }, { translateX }, { rotate }],
        },
      ]}
    >
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path d="M19 3C11.5 3.5 6.2 8.2 5 16.5C12.5 16.5 18 11.4 19 3Z" fill={color} />
        <Path d="M5 19.5C5 14.2 8.6 9.8 14.5 7.5" stroke="#173F35" strokeOpacity={0.28} strokeWidth={1.3} strokeLinecap="round" />
      </Svg>
    </Animated.View>
  );
}

export function BotanicalBackdrop() {
  return (
    <View style={styles.container} pointerEvents="none">
      <View style={styles.topHills}>
        <Svg width="100%" height="118" viewBox="0 0 390 118" preserveAspectRatio="none">
          <Path d="M0 82C90 38 195 96 290 50C335 30 365 38 390 24V0H0V82Z" fill="#F0F5E9" fillOpacity={0.9} />
          <Path d="M376 14C348 22 326 40 314 64C340 62 364 44 376 14Z" fill="#4E8B62" fillOpacity={0.14} />
          <Path d="M334 8C320 20 312 36 310 52C326 46 336 28 334 8Z" fill="#A3D977" fillOpacity={0.26} />
        </Svg>
      </View>

      {LEAVES.map((leaf) => (
        <FallingLeaf key={leaf.id} {...leaf} />
      ))}

      <View style={styles.bottomHills}>
        <Svg width="100%" height="84" viewBox="0 0 390 84" preserveAspectRatio="none">
          <Path d="M0 64C88 28 168 46 252 60C312 70 356 32 390 42V84H0V64Z" fill="#F0F5E9" fillOpacity={0.85} />
          <Path d="M0 74C110 48 210 68 390 54V84H0V74Z" fill="#4E8B62" fillOpacity={0.07} />
        </Svg>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { ...StyleSheet.absoluteFillObject, overflow: 'hidden', zIndex: 0 },
  topHills: { position: 'absolute', top: 0, left: 0, right: 0, height: 118 },
  bottomHills: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 84 },
  leaf: { position: 'absolute', top: 0 },
});
