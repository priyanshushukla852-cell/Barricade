import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useGameStore } from '../../store/gameStore';
import { useAnalysisStore } from '../../store/analysisStore';
import { EvalSparkline } from '../../components/ui/EvalSparkline';
import { analyzeGameAsync } from '@shared/game';
import type { AnalyzedMove, MoveClassification } from '@shared/game';
import type { PieceColor } from '@shared/types';

const PIECE_COLORS: Record<PieceColor, string> = {
  red: '#E24B4A',
  blue: '#378ADD',
};

const CLASSIFICATION_LABEL: Record<MoveClassification, string> = {
  best: 'Best',
  good: 'Good',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
};

// Deliberately outside the red/blue player-identity hues so a tag is never
// mistaken for "whose move" — the tag always ships with its text label too.
const CLASSIFICATION_COLOR: Record<MoveClassification, string> = {
  best: '#2E9E5B',
  good: '#3E9E8F',
  inaccuracy: '#D9A441',
  mistake: '#E0812F',
  blunder: '#B23A3A',
};

export default function AnalysisScreen() {
  const gameState = useGameStore((s) => s.gameState);
  const moveLog = useAnalysisStore((s) => s.moveLog);

  const [moves, setMoves] = useState<AnalyzedMove[]>([]);
  const [accuracy, setAccuracy] = useState<{ red: number; blue: number }>({ red: 100, blue: 100 });
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(moveLog.length);
  const [complete, setComplete] = useState(false);
  const [selectedPly, setSelectedPly] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    analyzeGameAsync(gameState?.timerConfig ?? 5, moveLog, {
      // Stream each graded move so the list, chart, and accuracy fill in live
      // instead of the user staring at a spinner until the whole game is done.
      onMove: ({ move, accuracy: acc, done: d, total: t }) => {
        if (cancelled) return;
        setMoves((prev) => [...prev, move]);
        setAccuracy(acc);
        setDone(d);
        setTotal(t);
      },
      shouldContinue: () => !cancelled, // stop burning CPU if the screen unmounts mid-run
    }).then(() => {
      if (!cancelled) setComplete(true);
    });
    return () => { cancelled = true; };
    // Analysis runs once per screen visit against the log captured for this game.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Before the first ply lands (~a few hundred ms), a brief spinner.
  if (moves.length === 0) {
    return (
      <SafeAreaView style={styles.screen}>
        <View style={styles.loadingContent}>
          <ActivityIndicator size="large" color="#4A3728" />
          <Text style={styles.loadingText}>Analyzing game…</Text>
        </View>
      </SafeAreaView>
    );
  }

  const evalValues = moves.map((m) => m.redPerspectiveEval);

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.backBtn}>
          <Text style={styles.backText}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>Game Analysis</Text>
        <View style={styles.backBtn} />
      </View>

      {!complete && (
        <View style={styles.analyzingStrip}>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${total > 0 ? Math.round((done / total) * 100) : 0}%` }]} />
          </View>
          <Text style={styles.analyzingText}>Analyzing… {done}/{total}</Text>
        </View>
      )}

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.accuracyRow}>
          <View style={styles.accuracyTile}>
            <Text style={[styles.accuracyValue, { color: PIECE_COLORS.red }]}>
              {Math.round(accuracy.red)}%
            </Text>
            <Text style={styles.accuracyLabel}>{complete ? 'Red accuracy' : 'Red · so far'}</Text>
          </View>
          <View style={styles.accuracyTile}>
            <Text style={[styles.accuracyValue, { color: PIECE_COLORS.blue }]}>
              {Math.round(accuracy.blue)}%
            </Text>
            <Text style={styles.accuracyLabel}>{complete ? 'Blue accuracy' : 'Blue · so far'}</Text>
          </View>
        </View>

        <EvalSparkline values={evalValues} selectedPly={selectedPly} onSelectPly={setSelectedPly} />

        <View style={styles.moveList}>
          {moves.map((move: AnalyzedMove) => {
            const selected = move.ply === selectedPly;
            return (
              <Pressable
                key={move.ply}
                style={[styles.moveRow, selected && styles.moveRowSelected]}
                onPress={() => setSelectedPly(move.ply)}
              >
                <View style={[styles.moveDot, { backgroundColor: PIECE_COLORS[move.color] }]} />
                <View style={styles.moveTextWrap}>
                  <Text style={styles.moveMain}>
                    <Text style={styles.moveNum}>{move.ply + 1}. </Text>
                    {move.color === 'red' ? 'Red' : 'Blue'}
                    <Text style={styles.moveNotation}>  {move.notation}</Text>
                  </Text>
                  {move.bestNotation && (
                    <Text style={styles.moveBest}>Engine preferred: {move.bestNotation}</Text>
                  )}
                </View>
                <View
                  style={[
                    styles.classificationPill,
                    { backgroundColor: `${CLASSIFICATION_COLOR[move.classification]}22` },
                  ]}
                >
                  <View style={[styles.classificationDot, { backgroundColor: CLASSIFICATION_COLOR[move.classification] }]} />
                  <Text style={[styles.classificationText, { color: CLASSIFICATION_COLOR[move.classification] }]}>
                    {CLASSIFICATION_LABEL[move.classification]}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FAF7F2', paddingTop: 20, paddingBottom: 20 },
  loadingContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingHorizontal: 48,
  },
  loadingText: { fontSize: 15, color: '#666', fontWeight: '600' },
  progressTrack: {
    width: '100%',
    height: 6,
    borderRadius: 3,
    backgroundColor: '#EEE6D8',
    overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: '#4A3728' },
  analyzingStrip: {
    paddingHorizontal: 20,
    paddingBottom: 10,
    gap: 6,
  },
  analyzingText: { fontSize: 12, color: '#8C8578', fontWeight: '600', textAlign: 'right' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
  },
  backBtn: { minWidth: 64 },
  backText: { fontSize: 15, color: '#4A3728', fontWeight: '600' },
  title: { fontSize: 20, fontWeight: '900', letterSpacing: 1, color: '#1A1A1A' },
  body: { paddingHorizontal: 20, paddingBottom: 40, gap: 20 },
  accuracyRow: { flexDirection: 'row', gap: 12 },
  accuracyTile: {
    flex: 1,
    backgroundColor: '#FFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EEE6D8',
    paddingVertical: 16,
    alignItems: 'center',
  },
  accuracyValue: { fontSize: 26, fontWeight: '900' },
  accuracyLabel: { fontSize: 12, color: '#888', fontWeight: '600', marginTop: 2 },
  moveList: { gap: 8 },
  moveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#EEE6D8',
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  moveRowSelected: { borderColor: '#4A3728' },
  moveDot: { width: 8, height: 8, borderRadius: 4, flexShrink: 0 },
  moveTextWrap: { flex: 1 },
  moveMain: { fontSize: 14, fontWeight: '700', color: '#1A1A1A' },
  moveNum: { color: '#8C8578', fontVariant: ['tabular-nums'] },
  moveNotation: { fontVariant: ['tabular-nums'], letterSpacing: 0.3 },
  moveBest: { fontSize: 12, color: '#888', marginTop: 2, fontVariant: ['tabular-nums'] },
  classificationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
    flexShrink: 0,
  },
  classificationDot: { width: 6, height: 6, borderRadius: 3 },
  classificationText: { fontSize: 11, fontWeight: '800' },
});
