// Keeps the game in this browser. What it reads back is untrusted: anyone can edit it, and an older or damaged version
// may be there. Without working storage the game plays on and is not saved.
import { createGame } from './core/game';
import type { Game } from './core/game';
import { LEVELS } from './core/generate';
import { hasOneSolution } from './core/grid';
import type { Grid } from './core/grid';

const STORAGE_KEY = 'sudoku.game';
const VERSION = 1;

/** The longest valid game has fewer than 600 characters. */
const MAX_LENGTH = 1000;
const MAX_NOTES = 0b111_111_111;

export function saveGame({ level, givens, entries, notes, elapsedMs }: Game): void {
  const saved = {
    v: VERSION,
    level,
    givens: givens.join(''),
    entries: entries.join(''),
    notes,
    elapsedMs: Math.floor(elapsedMs),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch {
    // Storage is blocked or full: the game lasts until the page closes.
  }
}

/** The saved game, not paused, or `null` if there is none that can be used. */
export function loadGame(): Game | null {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    return text === null || text.length > MAX_LENGTH ? null : readGame(JSON.parse(text));
  } catch {
    return null; // Storage is blocked, or the text is not JSON.
  }
}

/** Builds a new game from the checked values only. Other fields are ignored. */
function readGame(saved: unknown): Game | null {
  if (typeof saved !== 'object' || saved === null) return null;
  const fields = saved as Readonly<Record<string, unknown>>;
  const level = LEVELS.find((name) => name === fields.level);
  const givens = readDigits(fields.givens);
  const entries = readDigits(fields.entries);
  const notes = readNotes(fields.notes);
  const { elapsedMs } = fields;
  if (fields.v !== VERSION || !level || !givens || !entries || !notes || !isTime(elapsedMs)) return null;
  // A cell has a given, a digit of the player or notes, never two of them.
  if (givens.some((given, cell) => [given, entries[cell], notes[cell]].filter(Boolean).length > 1)) return null;
  // Last, because it is a search. It stops after a fixed number of steps, whatever the givens are.
  if (!hasOneSolution(givens)) return null;
  return { ...createGame(level, givens), entries, notes, elapsedMs };
}

function readDigits(value: unknown): Grid | null {
  return typeof value === 'string' && /^[0-9]{81}$/.test(value) ? [...value].map(Number) : null;
}

function readNotes(value: unknown): Grid | null {
  const isNotes = (item: unknown): item is number => Number.isInteger(item) && Number(item) >= 0 && Number(item) <= MAX_NOTES;
  return Array.isArray(value) && value.length === 81 && value.every(isNotes) ? value : null;
}

function isTime(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) >= 0;
}
