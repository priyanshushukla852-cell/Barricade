import { Dimensions, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { Position } from '@shared/types';

export const CELL_SIZE = (Dimensions.get('window').width - 32) / 9;

type Props = {
  position: Position;
  isHighlighted: boolean;
  onPress: () => void;
  fileLabel?: string; // chess-style file letter (a–i), shown on Red's starting row only
  rankLabel?: string; // chess-style rank number (1–9), shown on the left column only
};

export function SquareComponent({ isHighlighted, onPress, fileLabel, rankLabel }: Props) {
  return (
    <TouchableOpacity
      activeOpacity={isHighlighted ? 0.7 : 1}
      onPress={onPress}
      style={{
        width: CELL_SIZE,
        height: CELL_SIZE,
        backgroundColor: '#F5F0E8',
        borderWidth: 0.5,
        borderColor: '#C8BFA8',
      }}
    >
      {/* Coordinate labels — rendered first so an active square's highlight
          wash reads cleanly over them; as children they never intercept taps. */}
      {rankLabel !== undefined && <Text style={styles.rankLabel}>{rankLabel}</Text>}
      {fileLabel !== undefined && <Text style={styles.fileLabel}>{fileLabel}</Text>}
      {isHighlighted && (
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0,180,150,0.35)',
          }}
        />
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  rankLabel: {
    position: 'absolute',
    top: 1,
    left: 2,
    fontSize: 8,
    fontWeight: '700',
    color: '#B3A588',
  },
  fileLabel: {
    position: 'absolute',
    bottom: 1,
    right: 2,
    fontSize: 8,
    fontWeight: '700',
    color: '#B3A588',
  },
});
