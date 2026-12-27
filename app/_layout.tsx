import * as Sentry from '@sentry/react-native';
import { Stack } from 'expo-router';
import '../hooks/useAuth'; // registers onAuthStateChanged so hydrated flag is set on every launch

function RootLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="(game)" />
    </Stack>
  );
}

export default Sentry.wrap(RootLayout);
