// Draws the board and turns clicks, focus and keys on it into actions.
import type { BoardView, CellView } from './core/game';
import { ROWS } from './core/grid';

interface BoardActions {
  readonly select: (cell: number) => void;
  /** A digit from 1 to 9, or 0 to erase. */
  readonly enter: (digit: number) => void;
}

interface Board {
  readonly draw: (view: BoardView) => void;
  /** Moves the focus to the selected cell, or without one to the first empty cell. */
  readonly focus: () => void;
}

const LAST = 80;

/** Where each key moves to. At an edge it stays on the same cell. */
const MOVES: ReadonlyMap<string, (cell: number) => number> = new Map([
  ['ArrowUp', (cell) => (cell < 9 ? cell : cell - 9)],
  ['ArrowDown', (cell) => (cell > LAST - 9 ? cell : cell + 9)],
  ['ArrowLeft', (cell) => (cell % 9 === 0 ? cell : cell - 1)],
  ['ArrowRight', (cell) => (cell % 9 === 8 ? cell : cell + 1)],
  ['Home', (cell) => cell - (cell % 9)],
  ['End', (cell) => cell - (cell % 9) + 8],
]);

const CTRL_MOVES: ReadonlyMap<string, () => number> = new Map([
  ['Home', () => 0],
  ['End', () => LAST],
]);

function element(className: string, role: string): HTMLElement {
  const el = document.createElement('div');
  el.className = className;
  el.setAttribute('role', role);
  return el;
}

/** Sets an attribute to "true", or removes it. */
function mark(el: HTMLElement, attribute: string, on: boolean): void {
  if (on) el.setAttribute(attribute, 'true');
  else el.removeAttribute(attribute);
}

function cellName(index: number, { digit, given, conflict }: CellView): string {
  const parts = [`Row ${Math.floor(index / 9) + 1}`, `column ${(index % 9) + 1}`, digit === 0 ? 'empty' : `${digit}`];
  if (given) parts.push('given');
  if (conflict) parts.push('conflict');
  return parts.join(', ');
}

/** The digit that a key enters, 0 for the keys that erase, or undefined for any other key. */
function digitOf(key: string): number | undefined {
  if (key === 'Backspace' || key === 'Delete') return 0;
  return /^[0-9]$/.test(key) ? Number(key) : undefined;
}

/** Fills `root` with cells once. Drawing only updates them, because replacing the focused cell would lose the focus. */
export function createBoard(root: HTMLElement, { select, enter }: BoardActions): Board {
  const cells = Array.from({ length: LAST + 1 }, () => element('cell', 'gridcell'));
  root.replaceChildren(
    ...ROWS.map((indexes) => {
      const row = element('row', 'row');
      row.append(...indexes.map((index) => cells[index]));
      return row;
    }),
  );

  let locked = false;

  const cellAt = (event: Event): number => cells.indexOf(event.target as HTMLElement);

  // However a cell gets the focus, it becomes the selected one.
  root.addEventListener('focusin', (event) => {
    const cell = cellAt(event);
    if (cell !== -1) select(cell);
  });

  // A mouse or finger already moves the focus; a click made by assistive technology may not.
  root.addEventListener('click', (event) => cells[cellAt(event)]?.focus());

  root.addEventListener('keydown', (event) => {
    const { key, ctrlKey, metaKey, altKey } = event;
    if (metaKey || altKey) return;
    if (locked && (ctrlKey || !key.startsWith('Arrow'))) return;
    const next = (ctrlKey ? CTRL_MOVES : MOVES).get(key)?.(cellAt(event));
    const digit = ctrlKey ? undefined : digitOf(key);
    if (next !== undefined) cells[next].focus();
    else if (digit !== undefined) enter(digit);
    else return;
    event.preventDefault();
  });

  const draw = (board: BoardView): void => {
    const { cells: views } = board;
    locked = board.locked;
    const selected = views.findIndex((view) => view.selected);
    const firstEmpty = views.findIndex((view) => view.digit === 0);
    const tabStop = selected !== -1 ? selected : Math.max(firstEmpty, 0);
    views.forEach((view, index) => {
      const el = cells[index];
      el.textContent = view.digit === 0 ? '' : `${view.digit}`;
      el.tabIndex = index === tabStop ? 0 : -1;
      el.setAttribute('aria-label', cellName(index, view));
      mark(el, 'aria-selected', view.selected);
      mark(el, 'aria-readonly', view.given);
      mark(el, 'aria-invalid', view.conflict);
      el.classList.toggle('peer', view.peer);
      el.classList.toggle('same', view.same);
    });
  };

  const focus = (): void => cells.find((cell) => cell.tabIndex === 0)?.focus();

  return { draw, focus };
}
