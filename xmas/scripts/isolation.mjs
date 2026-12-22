// Shared between the inlined storage shim and the renderer. Never put a gift into
// the user's own album, even when coming from a file or a malformed link.
export function scope(embedded, query) {
  const clean = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,96}$/.test(id);
  if (embedded) {
    try {
      const { id } = JSON.parse(embedded.textContent);
      if (clean(id)) return 'noel:file:' + id;
    } catch {}
    return 'noel:file:invalid';
  }
  if (query) return 'noel:link:' + (clean(query) ? query : 'invalid');
  return 'noel:home';
}
