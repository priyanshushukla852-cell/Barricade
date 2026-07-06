import { Pressable, Share, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { useAuthStore } from '../../store/authStore';

const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.priyanshu.barricade';

// Opens the native Android share sheet with a challenge message + store link.
// Personalized with the sender's nickname so the invite reads like a challenge
// from a person, not an ad. Fire-and-forget: share-sheet dismissal is not an
// error worth surfacing.
async function shareInvite(nickname: string | null): Promise<void> {
  const challenge = nickname
    ? `${nickname} challenges you to Barricade! ⚔️`
    : 'You have been challenged to Barricade! ⚔️';
  try {
    await Share.share({
      message: `${challenge}\nRace your piece across the board and wall off your rival.\n\n${PLAY_STORE_URL}`,
    });
  } catch {
    // user dismissed the sheet or no share targets — nothing to handle
  }
}

interface InviteButtonProps {
  // 'button' = bordered secondary button (Result/Profile screens);
  // 'link' = underlined footer text link (Home screen).
  variant?: 'button' | 'link';
  label?: string;
  // Layout adjustments from the host screen (margins etc.).
  style?: StyleProp<ViewStyle>;
}

export function InviteButton({ variant = 'button', label = 'Invite a Friend', style }: InviteButtonProps) {
  const nickname = useAuthStore((s) => s.nickname);

  if (variant === 'link') {
    return (
      <Pressable style={[styles.linkBtn, style]} onPress={() => shareInvite(nickname)}>
        <Text style={styles.linkText}>{label}</Text>
      </Pressable>
    );
  }

  return (
    <Pressable style={[styles.btn, style]} onPress={() => shareInvite(nickname)}>
      <Text style={styles.btnText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    height: 50,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#4A3728',
  },
  btnText: { color: '#4A3728', fontSize: 16, fontWeight: '600' },
  linkBtn: { alignItems: 'center', paddingVertical: 16 },
  linkText: {
    fontSize: 14,
    color: '#AAA',
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
});
