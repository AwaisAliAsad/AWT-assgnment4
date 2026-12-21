// WhatsApp-style formatting for chat bubbles: *bold* and line breaks.
// Returns React elements, never an HTML string, so React escapes the text:
// a message like <img src=x onerror=alert(1)> is shown, not run.
import { Fragment, createElement as h } from 'react';

export function formatWhatsApp(text = '') {
  return String(text).split('\n').map((line, i) => h(Fragment, { key: i },
    i > 0 && h('br'),
    ...line.split(/(\*[^*\n]+\*)/g).map((part, j) => (
      /^\*[^*]+\*$/.test(part) ? h('b', { key: j }, part.slice(1, -1)) : part
    )),
  ));
}
