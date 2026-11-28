// Feature modules for the system group. Each entry is a module object; see ./README.md.
import ollama from './system/ollama.js';
import disks from './system/disks.js';
import minecraft from './system/minecraft.js';
import updates from './system/updates.js';
import extensions from './system/extensions.js';
import scheduled from './system/scheduled.js';

export default [ollama, disks, minecraft, updates, extensions, scheduled];
