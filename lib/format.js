// WhatsApp-style formatting for chat bubbles: *bold* and line breaks.
export function formatWhatsApp(text = '') {
  return String(text)
    .replace(/\*(.+?)\*/g, '<b>$1</b>')
    .replace(/\n/g, '<br>');
}
