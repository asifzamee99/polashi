/** On a phone the page scrolls; on a wide screen the middle column does. Starts both at the top. */
export function toTop() {
  window.scrollTo(0, 0);
  document.querySelector('.stage')?.scrollTo(0, 0);
}
