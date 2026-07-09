import { Linking, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';

const FEEDBACK_EMAIL = 'priyanshushukla852@gmail.com';

function openFeedbackEmail(): void {
  const subject = encodeURIComponent('Barricade feedback');
  const body = encodeURIComponent('Describe the issue or suggestion:\n\n\n');
  Linking.openURL(`mailto:${FEEDBACK_EMAIL}?subject=${subject}&body=${body}`).catch(() => {
    // no mail client configured — nothing to handle
  });
}

interface FeedbackButtonProps {
  label?: string;
  style?: StyleProp<ViewStyle>;
}

export function FeedbackButton({ label = 'Report a Problem', style }: FeedbackButtonProps) {
  return (
    <Pressable style={[styles.linkBtn, style]} onPress={openFeedbackEmail}>
      <Text style={styles.linkText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  linkBtn: { alignItems: 'center', paddingVertical: 16 },
  linkText: {
    fontSize: 14,
    color: '#AAA',
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
});
