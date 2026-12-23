// Its own module so tests can replace it; jsdom can't reload.
export function reloadPage(): void {
  window.location.reload();
}
