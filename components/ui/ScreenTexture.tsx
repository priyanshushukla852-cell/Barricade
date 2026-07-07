import { StyleSheet, View, useWindowDimensions } from 'react-native';

interface ScreenTextureProps {
  color?: string;
  opacity?: number;
  tileSize?: number;
}

// A faint watermark of the game's own 9x9 board grid, meant for sparse chrome
// screens (Home, Profile, Lobby, Result) — never the live game screen, where
// every bit of contrast is needed for walls and pieces. Plain Views rather
// than an SVG/image tile, matching this codebase's no-SVG convention and
// avoiding a new native dependency.
export function ScreenTexture({ color = '#4A3728', opacity = 0.05, tileSize = 32 }: ScreenTextureProps) {
  const { width, height } = useWindowDimensions();
  const cols = Math.ceil(width / tileSize) + 1;
  const rows = Math.ceil(height / tileSize) + 1;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {Array.from({ length: cols }, (_, i) => (
        <View key={`v${i}`} style={[styles.vLine, { left: i * tileSize, backgroundColor: color, opacity }]} />
      ))}
      {Array.from({ length: rows }, (_, i) => (
        <View key={`h${i}`} style={[styles.hLine, { top: i * tileSize, backgroundColor: color, opacity }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  vLine: { position: 'absolute', top: 0, bottom: 0, width: 1 },
  hLine: { position: 'absolute', left: 0, right: 0, height: 1 },
});
