import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

// Imperative (non-hook) players so gameStore — plain Zustand code, not a
// component — can fire a sound as a side effect of a state update, the same
// way it fires for every mode (local/computer/online all funnel through
// setGameState). Created once at module load and replayed from the start
// each time, rather than a new player per play, to avoid a decode per move.
const movePlayer: AudioPlayer = createAudioPlayer(require('../assets/sounds/move.wav'));
const wallPlayer: AudioPlayer = createAudioPlayer(require('../assets/sounds/wall.wav'));

const MUTED_KEY = 'gameSoundsMuted';
let muted = false;
const listeners = new Set<(muted: boolean) => void>();

// Loaded once at module init; the in-memory flag is authoritative for the
// rest of the session, this just seeds it from the last session's choice.
AsyncStorage.getItem(MUTED_KEY)
  .then((val) => {
    if (val === 'true') {
      muted = true;
      listeners.forEach((l) => l(muted));
    }
  })
  .catch(() => {}); // default (unmuted) is a fine fallback

export function setGameSoundsMuted(value: boolean): void {
  muted = value;
  listeners.forEach((l) => l(muted));
  AsyncStorage.setItem(MUTED_KEY, value ? 'true' : 'false').catch(() => {});
}

export function areGameSoundsMuted(): boolean {
  return muted;
}

// Lets a component mirror the mute flag in its own render state, including
// the async load-from-storage completing after the component already mounted.
export function subscribeGameSoundsMuted(listener: (muted: boolean) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function replay(player: AudioPlayer): void {
  if (muted) return;
  player.seekTo(0);
  player.play();
}

export function playMoveSound(): void {
  replay(movePlayer);
}

export function playWallSound(): void {
  replay(wallPlayer);
}
