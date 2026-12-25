import { FontDisplay } from 'expo-font';

// The same letters in a small file (made by scripts/story-font.py), so the first page opens soon on a slow line.
// Stories can be read before it arrives, and a kanji it lacks is drawn in the browser's own letters.
export const storyFont = { ShipporiMincho_600SemiBold: { uri: require('../assets/fonts/ShipporiMincho-600-web.woff2'), display: FontDisplay.SWAP } };
