import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSequence,
  withTiming,
  useReducedMotion,
} from 'react-native-reanimated';
import { useGameStore } from '../../store/gameStore';

// `thinking` — VS Computer only: the AI's synchronous search is (about to
// start) running, so show "Thinking…" instead of "Opponent's turn". Must be
// rendered before the search blocks the JS thread; the game screen flips the
// flag during the pre-move delay.
export function TurnIndicator({ thinking = false }: { thinking?: boolean }) {
  const gameState = useGameStore((s) => s.gameState);
  const playerColor = useGameStore((s) => s.playerColor);
  const reducedMotion = useReducedMotion();

  const scale = useSharedValue(1);

  useEffect(() => {
    if (!reducedMotion && gameState?.currentTurn) {
      scale.value = withSequence(
        withTiming(1.08, { duration: 150 }),
        withTiming(1, { duration: 150 }),
      );
    }
  }, [gameState?.currentTurn, reducedMotion, scale]);

  const dotAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  if (!gameState) return null;

  const isMyTurn = playerColor === gameState.currentTurn;
  const dotColor = gameState.currentTurn === 'red' ? '#E24B4A' : '#378ADD';
  const isLocalGame = playerColor === null;

  const label = isLocalGame
    ? `${gameState.currentTurn === 'red' ? 'Red' : 'Blue'}'s turn`
    : isMyTurn
    ? 'Your turn'
    : thinking
    ? 'Thinking…'
    : "Opponent's turn";

  const labelColor = isLocalGame
    ? dotColor
    : isMyTurn
    ? '#22AA66'
    : '#888888';

  return (
    <View style={styles.container}>
      <Animated.View
        style={[styles.dot, { backgroundColor: dotColor }, dotAnimatedStyle]}
      />
      <Text style={[styles.label, { color: labelColor }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  label: { fontSize: 16, fontWeight: '600' },
});
