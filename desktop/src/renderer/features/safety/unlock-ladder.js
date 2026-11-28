// Unlock ladder module: used by element locks. See ladder.js for the steps.
import { climbLadder } from './ladder.js';

export default {
  id: 'unlock-ladder',
  title: 'Unlock ladder',
  icon: 'M7 3v18M17 3v18M7 7h10M7 12h10M7 17h10',
  category: 'safety',
  description: 'Unlocking climbs three rungs: confirm, a 5 second wait, then an authenticator code if set up.',
  async init() { window.__mqbUnlockLadder = (ctx, opts) => climbLadder(ctx, opts); },
  commands() { return []; },
};
