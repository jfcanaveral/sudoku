// Thin screen layer. Writes to the page only with textContent, hidden and attributes (never HTML strings).
function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

function div(className: string, children: readonly HTMLElement[] = []): HTMLElement {
  const el = document.createElement('div');
  el.className = className;
  el.append(...children);
  return el;
}

function emptyRows(): HTMLElement[] {
  return Array.from({ length: 9 }, () => div('row', Array.from({ length: 9 }, () => div('cell'))));
}

byId('board').replaceChildren(...emptyRows());

// Hidden in the HTML so that without JavaScript only the message to turn it on shows.
byId('app').hidden = false;
