// The dialog that asks for a level before it starts a new game.
import type { Level } from './core/generate';

interface NewGameParts {
  readonly dialog: HTMLDialogElement;
  readonly form: HTMLFormElement;
  readonly warning: HTMLElement;
  readonly cancel: HTMLElement;
  readonly openers: readonly HTMLElement[];
}

interface NewGameActions {
  /** The level to choose at first, and whether a new game would lose digits of the player. */
  readonly current: () => { readonly level: Level; readonly inProgress: boolean };
  readonly start: (level: Level) => void;
}

export function connectNewGame(
  { dialog, form, warning, cancel, openers }: NewGameParts,
  { current, start }: NewGameActions,
): void {
  const levels = form.elements.namedItem('level') as RadioNodeList;

  const open = (opener: HTMLElement): void => {
    const { level, inProgress } = current();
    levels.value = level;
    warning.hidden = !inProgress;
    // Read out when the dialog opens. A hidden warning would be read out too, so then there is no reference to it.
    if (inProgress) dialog.setAttribute('aria-describedby', warning.id);
    else dialog.removeAttribute('aria-describedby');
    // Closing returns the focus to where it was, and Safari does not focus a button that is clicked.
    opener.focus();
    dialog.showModal();
    form.querySelector<HTMLElement>(':checked')?.focus();
  };

  for (const opener of openers) opener.addEventListener('click', () => open(opener));
  cancel.addEventListener('click', () => dialog.close());
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    dialog.close(); // First, because it moves the focus, which the new game then takes.
    start(levels.value as Level);
  });
}
