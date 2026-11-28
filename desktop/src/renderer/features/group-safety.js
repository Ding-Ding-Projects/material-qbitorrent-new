// Feature modules for the safety group. Each entry is a module object; see ./README.md.
import superConfirmation from './safety/super-confirmation.js';
import elementLocks from './safety/locks.js';
import unlockLadder from './safety/unlock-ladder.js';
import authenticator from './safety/authenticator.js';
import qrPairing from './safety/pairing.js';
import supportTickets from './safety/tickets.js';
import localHistory from './safety/history.js';

export { superConfirm } from './safety/confirm.js';
export default [superConfirmation, elementLocks, unlockLadder, authenticator, qrPairing, supportTickets, localHistory];
