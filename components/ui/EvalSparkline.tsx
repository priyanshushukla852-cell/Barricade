import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

interface EvalSparklineProps {
  // Per-ply eval from red's perspective: positive = red ahead, negative = blue ahead.
  values: number[];
  selectedPly: number | null;
  onSelectPly: (ply: number) => void;
}

const BAR_WIDTH = 6;
const BAR_GAP = 2;
const HALF_HEIGHT = 60; // px from the zero line to the top/bottom edge
// Evals beyond this magnitude still render as a maxed-out bar rather than
// stretching the whole chart to fit one outlier ply.
const MAX_DISPLAY_EVAL = 6;

const RED = '#E24B4A';
const BLUE = '#378ADD';

export function EvalSparkline({ values, selectedPly, onSelectPly }: EvalSparklineProps) {
  if (values.length === 0) return null;

  return (
    <View>
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: RED }]} />
          <Text style={styles.legendText}>Red ahead</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: BLUE }]} />
          <Text style={styles.legendText}>Blue ahead</Text>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll}>
        <View style={[styles.chart, { height: HALF_HEIGHT * 2 }]}>
          <View style={[styles.zeroLine, { top: HALF_HEIGHT }]} />
          {values.map((value, ply) => {
            const clamped = Math.max(-MAX_DISPLAY_EVAL, Math.min(MAX_DISPLAY_EVAL, value));
            const barHeight = Math.max(2, (Math.abs(clamped) / MAX_DISPLAY_EVAL) * HALF_HEIGHT);
            const isRedAhead = value >= 0;
            const selected = ply === selectedPly;
            return (
              <Pressable
                key={ply}
                onPress={() => onSelectPly(ply)}
                style={[styles.barSlot, { marginRight: BAR_GAP }]}
                hitSlop={{ top: 8, bottom: 8, left: 1, right: 1 }}
              >
                <View
                  style={[
                    styles.bar,
                    {
                      height: barHeight,
                      backgroundColor: isRedAhead ? RED : BLUE,
                      opacity: selected || selectedPly === null ? 1 : 0.35,
                    },
                    isRedAhead
                      ? { bottom: HALF_HEIGHT, borderTopLeftRadius: 3, borderTopRightRadius: 3 }
                      : { top: HALF_HEIGHT, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  legendRow: {
    flexDirection: 'row',
    gap: 16,
    paddingHorizontal: 4,
    marginBottom: 8,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 12, color: '#666', fontWeight: '600' },
  scroll: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EEE6D8',
  },
  chart: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 0,
  },
  zeroLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: '#D0C8B8',
  },
  barSlot: {
    width: BAR_WIDTH,
    height: HALF_HEIGHT * 2,
    justifyContent: 'flex-start',
  },
  bar: {
    position: 'absolute',
    width: BAR_WIDTH,
  },
});
