// Feature modules for the personal group. Each entry is a module object; see ./README.md.
// School mode comes first so the other modules know about it when they start.
import schoolMode from './personal/school-mode.js';
import language from './personal/language.js';
import funnyEmoji from './personal/funny-emoji.js';
import adhdModes from './personal/adhd-modes.js';
import narration from './personal/narration.js';
import dimSum from './personal/dim-sum.js';
import appearanceEditor from './look/appearance-editor.js';
import logoCustomization from './look/logo-customization.js';

export default [schoolMode, language, funnyEmoji, adhdModes, narration, dimSum, appearanceEditor, logoCustomization];
