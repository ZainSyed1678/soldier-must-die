// Synthesising every sound takes over a second, so it happens off the main thread.
import { build } from './audio.js';
const sounds = build();
postMessage(sounds, Object.values(sounds).flat().map((d) => d.buffer));
