// src/audio/mockLibrary.ts
type Track = { uri: string; title: string; artist: string; album: string; durationMs: number; format: string; sampleRateHz: number; bitDepth: number; };

export const MOCK_TRACKS: Track[] = [
  {
    uri: 'file:///storage/emulated/0/Music/FLAC/midnight_signal.flac',
    title: 'Midnight Signal (24-bit Master)',
    artist: 'Kora & The Analogues',
    album: 'Nocturne Sessions',
    durationMs: 248000,
    format: 'FLAC',
    sampleRateHz: 96000,
    bitDepth: 24,
  },
  {
    uri: 'file:///storage/emulated/0/Music/Opus/nairobi_rain.opus',
    title: 'Nairobi Rain (Late Night Mix)',
    artist: 'Sauti Lab',
    album: 'Concrete & Velvet',
    durationMs: 196000,
    format: 'OPUS',
    sampleRateHz: 48000,
    bitDepth: 16,
  },
  {
    uri: 'file:///storage/emulated/0/Music/MP3/tape_hiss.mp3',
    title: 'Tape Hiss & Coffee',
    artist: 'Lo-Fi Syndicate',
    album: '4-Track Diaries',
    durationMs: 164000,
    format: 'MP3',
    sampleRateHz: 44100,
    bitDepth: 16,
  },
];