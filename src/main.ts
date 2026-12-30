// Thin screen layer. Writes to the page only with textContent, hidden and attributes (never HTML strings).
function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

// Hidden in the HTML so that without JavaScript only the message to turn it on shows.
byId('app').hidden = false;
