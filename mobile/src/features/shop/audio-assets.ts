import type { SoundCode } from './catalog';

// Literal requires let Metro bundle every original local file; no remote audio downloads.
export const soundAssets: Record<SoundCode, number> = {
  sound_classic_ding: require('../../../assets/sounds/sound_classic_ding.wav'),
  sound_bubble_pop: require('../../../assets/sounds/sound_bubble_pop.wav'),
  sound_gentle_chimes: require('../../../assets/sounds/sound_gentle_chimes.wav'),
  sound_pixel_level_up: require('../../../assets/sounds/sound_pixel_level_up.wav'),
  sound_victory_fanfare: require('../../../assets/sounds/sound_victory_fanfare.wav'),
  sound_cosmic_echo: require('../../../assets/sounds/sound_cosmic_echo.wav'),
};
