// Sentry must start before anything else is loaded. It can only report crashes
// that happen after Sentry.init(), so an error thrown while the router, Firebase
// or Google Sign-In modules load would otherwise never reach it.
import './lib/sentry';
import 'expo-router/entry';
