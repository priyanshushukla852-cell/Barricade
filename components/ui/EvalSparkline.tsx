import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { MoveClassification } from '@shared/game';
import { CLASSIFICATION_COLOR, CLASSIFICATION_LABEL, FLAGGED_CLASSIFICATIONS } from './moveClassificationStyle';

interface EvalSparklineProps {
  // Per-ply eval from red's perspective: positive = red ahead, negative = blue ahead.
  values: number[];
  // Parallel to values — drives the per-move severity dot.
  classifications: MoveClassification[];
  selectedPly: number | null;
  onSelectPly: (ply: number) => void;
}

const BAR_WIDTH = 6;
const BAR_GAP = 2;
const HALF_HEIGHT = 60; // px from the zero line to the top/bottom edge
// Evals beyond this magnitude still render as a maxed-out bar rather than
// stretching the whole chart to fit one outlier ply.
const MAX_DISPLAY_EVAL = 6;
const DOT_SIZE = 7;

const RED = '#E24B4A';
const BLUE = '#378ADD';
const SURFACE = '#FFF'; // matches .scroll background — the dot's contrast ring

// Legend order for the severity key: worst first, since that's what the eye
// is meant to hunt for on the chart.
const SEVERITY_LEGEND: MoveClassification[] = ['blunder', 'mistake', 'inaccuracy'];

export function EvalSparkline({ values, classifications, selectedPly, onSelectPly }: EvalSparklineProps) {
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
        <View style={styles.legendDivider} />
        {SEVERITY_LEGEND.map((c) => (
          <View key={c} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: CLASSIFICATION_COLOR[c] }]} />
            <Text style={styles.legendText}>{CLASSIFICATION_LABEL[c]}</Text>
          </View>
        ))}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll}>
        <View style={[styles.chart, { height: HALF_HEIGHT * 2 }]}>
          {/* Pinned axis labels so the up/down halves are self-explanatory. */}
          <Text style={[styles.axisLabel, { color: RED, top: 4 }]}>Red ahead ▲</Text>
          <Text style={[styles.axisLabel, { color: BLUE, bottom: 4 }]}>Blue ahead ▼</Text>
          <View style={[styles.zeroLine, { top: HALF_HEIGHT }]} />
          {values.map((value, ply) => {
            const clamped = Math.max(-MAX_DISPLAY_EVAL, Math.min(MAX_DISPLAY_EVAL, value));
            const barHeight = Math.max(2, (Math.abs(clamped) / MAX_DISPLAY_EVAL) * HALF_HEIGHT);
            const isRedAhead = value >= 0;
            const selected = ply === selectedPly;
            const classification = classifications[ply];
            const flagged = classification && FLAGGED_CLASSIFICATIONS.has(classification);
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
                      ? { bottom: HALF_HEIGHT, borderTopLeftRadius: 4, borderTopRightRadius: 4 }
                      : { top: HALF_HEIGHT, borderBottomLeftRadius: 4, borderBottomRightRadius: 4 },
                  ]}
                />
                {flagged && (
                  <View
                    style={[
                      styles.severityDot,
                      {
                        backgroundColor: CLASSIFICATION_COLOR[classification],
                        opacity: selected || selectedPly === null ? 1 : 0.35,
                      },
                      isRedAhead
                        ? { bottom: HALF_HEIGHT + barHeight }
                        : { top: HALF_HEIGHT + barHeight },
                    ]}
                  />
                )}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
      <Text style={styles.caption}>
        One bar per move: above the line means Red is ahead after that move, below means Blue is
        ahead, and a taller bar means a bigger advantage. Dots mark inaccuracies, mistakes and
        blunders. Tap a bar to highlight the move.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 4,
    marginBottom: 8,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDivider: {
    width: 1,
    height: 12,
    backgroundColor: '#D0C8B8',
  },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  axisLabel: {
    position: 'absolute',
    left: 8,
    fontSize: 10,
    fontWeight: '800',
    opacity: 0.55,
    zIndex: 1,
  },
  caption: {
    fontSize: 11,
    color: '#8C8578',
    lineHeight: 15,
    marginTop: 8,
    paddingHorizontal: 4,
  },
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
  // A contrast ring (surface-colored border) so the severity color reads
  // against either a red or a blue bar underneath it, regardless of hue clash.
  severityDot: {
    position: 'absolute',
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    left: (BAR_WIDTH - DOT_SIZE) / 2,
    borderWidth: 1.5,
    borderColor: SURFACE,
  },
});
