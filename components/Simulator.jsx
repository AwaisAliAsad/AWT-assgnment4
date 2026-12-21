'use client';
import { useEffect, useRef, useState } from 'react';
import { formatWhatsApp } from '@/lib/format.js';
import { DEMO_WA_ID } from '@/lib/shop.js';

const RTL = /[؀-ۿݐ-ݿ]/;
const SAMPLES = [
  ['اردو', 'آج دس کلو چینی ایک سو اسی روپے کلو بیچی ہے'],
  ['اردو', 'پچاس کلو آٹا ایک سو بیس روپے کلو خریدا'],
  ['اردو', 'چینی کتنی باقی ہے؟'],
  ['اردو', 'علی کو دو کلو چاول ادھار دیے'],
  ['اردو', 'آج کا حساب بتاؤ'],
  ['Roman', 'bijli ka bill 2000 rupay diya'],
  ['پښتو', 'نن مې لس کیلو بوره وپلورل'],
  ['हिन्दी', 'आज दस किलो चीनी बेची'],
  ['English', 'how much sugar is left'],
];
const WELCOME = 'السلام علیکم! 🌙 میں آپ کا کاروباری اسسٹنٹ ہوں۔\nبس بول کر بتائیں — فروخت، خریداری، اسٹاک یا حساب۔\n\n*Hold 🎤 and speak, tap a sample below, or type.*';
const money = (n) => `PKR ${Number(n ?? 0).toLocaleString()}`;

function Bubble({ m }) {
  return (
    <div className={`msg ${m.side}${RTL.test(m.text) ? ' rtl' : ''}`}>
      <span dangerouslySetInnerHTML={{ __html: formatWhatsApp(m.text) }} />
      <span className="time">{m.time}</span>
    </div>
  );
}

function Pipeline({ meta }) {
  if (!meta) return <ol className="pipeline"><li className="empty">Send a message to see the pipeline.</li></ol>;
  const conf = meta.confidence != null ? `${Math.round(meta.confidence * 100)}%` : '—';
  const slots = Object.entries(meta.slots ?? {})
    .filter(([k, v]) => v != null && v !== false && !['bareValue', 'productSource', 'amountDerived'].includes(k));
  const steps = [
    ['1 · Transcript', <><span className="value">{meta.transcript || '—'}</span> <span className="chip">stt: {meta.sttProvider ?? '—'}</span></>],
    ['2 · Language', <span className="chip">{meta.language ?? '—'}</span>],
    ['3 · Intent', <><span className="value mono">{meta.intent ?? 'unknown'}</span> <span className="chip">confidence {conf}</span> <span className="chip">engine: {meta.nluEngine ?? '—'}</span></>],
    ['4 · Slots', slots.length ? slots.map(([k, v]) => <span className="chip" key={k}>{k}: {String(v)}</span>) : <span className="chip">none</span>],
    ['5 · Action', meta.executed ? <span className="chip good">recorded · {meta.resultType}</span>
      : meta.asked ? <span className="chip warn">asked for {meta.asked}</span> : <span className="chip">no write</span>],
    ['6 · Reply', <span className="chip">{meta.elapsedMs} ms end-to-end</span>],
  ];
  return <ol className="pipeline">{steps.map(([l, b]) => <li key={l}><div className="label">{l}</div><div>{b}</div></li>)}</ol>;
}

export default function Simulator({ config, offline }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [lang, setLang] = useState('ur-PK');
  const [tab, setTab] = useState('pipeline');
  const [meta, setMeta] = useState(null);
  const [state, setState] = useState(null);
  const [live, setLive] = useState(false);
  const chatRef = useRef(null);
  const recognizer = useRef(null);
  const recorder = useRef(null);

  const push = (text, side) => setMessages((ms) => [...ms, {
    id: crypto.randomUUID(), text, side,
    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  }]);

  useEffect(() => { push(WELCOME, 'in'); refresh(); }, []);
  useEffect(() => { chatRef.current?.scrollTo(0, chatRef.current.scrollHeight); }, [messages]);

  async function refresh() {
    try { setState(await (await fetch(`/api/state?waId=${encodeURIComponent(DEMO_WA_ID)}`)).json()); } catch {}
  }

  function speak(text, language) {
    if (!('speechSynthesis' in window)) return;
    const voiceFor = { ur: 'ur-PK', hi: 'hi-IN', pa: 'pa-IN', ps: 'ps-AF', sd: 'sd-PK', en: 'en-US' };
    const u = new SpeechSynthesisUtterance(text.replace(/[*]/g, ''));
    u.lang = voiceFor[language] ?? lang;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }

  async function send(text) {
    if (!text.trim()) return;
    push(text, 'out');
    try {
      const res = await fetch('/api/message', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ waId: DEMO_WA_ID, text, wantVoice: true }),
      });
      const data = await res.json();
      if (!res.ok) return push(`⚠️ ${data.error ?? 'request failed'}`, 'in');
      push(data.text, 'in');
      speak(data.text, data.meta.language);
      setMeta(data.meta);
      refresh();
    } catch (err) { push(`⚠️ ${err.message}`, 'in'); }
  }

  // Whisper transcription straight from the browser when speech recognition is missing.
  async function transcribeInBrowser(blob) {
    const form = new FormData();
    form.append('file', blob, 'voice.webm');
    form.append('model', 'whisper-1');
    const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.NEXT_PUBLIC_OPENAI_API_KEY}` },
      body: form,
    });
    return (await res.json()).text;
  }

  async function micDown() {
    const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    try {
      if (Recognition) {
        const r = new Recognition();
        r.lang = lang;
        r.onresult = (e) => send(e.results[0][0].transcript);
        r.onend = () => setLive(false);
        r.start(); recognizer.current = r; setLive(true);
      } else {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const rec = new MediaRecorder(stream); const chunks = [];
        rec.ondataavailable = (e) => chunks.push(e.data);
        rec.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          const text = await transcribeInBrowser(new Blob(chunks, { type: rec.mimeType }));
          if (text) send(text);
        };
        rec.start(); recorder.current = rec; setLive(true);
      }
    } catch (err) { push(`⚠️ microphone: ${err.message}`, 'in'); setLive(false); }
  }
  function micUp() {
    recognizer.current?.stop(); recognizer.current = null;
    if (recorder.current?.state === 'recording') recorder.current.stop();
    recorder.current = null; setLive(false);
  }

  const s = state;
  const receivable = s ? s.parties.filter((p) => p.kind === 'customer').reduce((a, p) => a + p.balance, 0) : 0;
  const payable = s ? s.parties.filter((p) => p.kind === 'supplier').reduce((a, p) => a + p.balance, 0) : 0;

  return (
    <>
      <header className="topbar">
        <div className="brand"><span className="logo">🎙️</span>
          <div><h1>Awaaz</h1><p>AI-powered multilingual WhatsApp business assistant</p></div></div>
        <div className="status">
          <span className="dot ok" />
          <span>{offline ? 'offline-demo' : 'connected'} · stt:{config.stt.provider} · nlu:{config.nlu.provider} · tts:{config.tts.provider}</span>
          <a className="owner-link" href="/dashboard">Owner dashboard →</a>
        </div>
      </header>

      <main className="layout">
        <section className="phone">
          <div className="phone-head">
            <div className="avatar">🏪</div>
            <div className="who"><strong>Awaaz Assistant</strong>
              <small>{s ? `${s.business.wa_id} · ${s.business.language}` : DEMO_WA_ID}</small></div>
          </div>
          <div className="chat" ref={chatRef} aria-live="polite">
            {messages.map((m) => <Bubble key={m.id} m={m} />)}
          </div>
          <form className="composer" onSubmit={(e) => { e.preventDefault(); send(input); setInput(''); }}>
            <select value={lang} onChange={(e) => setLang(e.target.value)} title="Speech recognition language">
              <option value="ur-PK">اردو</option><option value="hi-IN">हिन्दी</option>
              <option value="pa-IN">ਪੰਜਾਬੀ</option><option value="ps-AF">پښتو</option>
              <option value="sd-PK">سنڌي</option><option value="en-US">English</option>
            </select>
            <input value={input} onChange={(e) => setInput(e.target.value)}
              placeholder="Type, or hold the mic and speak…" autoComplete="off" />
            <button type="button" className={`mic${live ? ' live' : ''}`} title="Hold to speak"
              onMouseDown={micDown} onMouseUp={micUp} onMouseLeave={() => live && micUp()}>🎤</button>
            <button type="submit" className="send" title="Send">➤</button>
          </form>
          <div className="samples">
            {SAMPLES.map(([tag, phrase]) => (
              <button key={phrase} title={phrase} onClick={() => send(phrase)}>{tag}: {phrase.slice(0, 26)}…</button>))}
          </div>
        </section>

        <section className="panel">
          <div className="tabs">
            {['pipeline', 'stock', 'ledger', 'summary'].map((t) => (
              <button key={t} className={`tab${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>
                {t === 'summary' ? 'Today' : t[0].toUpperCase() + t.slice(1)}</button>))}
          </div>
          {tab === 'pipeline' && <><p className="hint">How the last message was processed, stage by stage.</p><Pipeline meta={meta} /></>}
          {tab === 'stock' && (
            <table className="grid"><thead><tr><th>Item</th><th>Stock</th><th>Price</th></tr></thead><tbody>
              {s?.products.length ? s.products.map((p) => (
                <tr key={p.id}><td>{p.name}</td><td className={`num ${p.stock_qty <= 0 ? 'low' : ''}`}>{p.stock_qty} {p.unit}</td>
                  <td className="num">{p.sale_price != null ? money(p.sale_price) : '—'}</td></tr>))
                : <tr className="empty"><td colSpan={3}>No items yet — record a purchase or add stock.</td></tr>}
            </tbody></table>)}
          {tab === 'ledger' && (<>
            <div className="dues"><div><span>Receivable</span><strong>{money(receivable)}</strong></div>
              <div><span>Payable</span><strong>{money(payable)}</strong></div></div>
            <table className="grid"><thead><tr><th>Type</th><th>Detail</th><th>Amount</th></tr></thead><tbody>
              {s?.transactions.length ? s.transactions.map((t) => (
                <tr key={t.id}><td>{t.type.replace('_', ' ')}</td>
                  <td>{[t.product_name, t.qty != null ? `${t.qty} ${t.unit ?? ''}` : null, t.party_name, t.note].filter(Boolean).join(' · ') || '—'}</td>
                  <td className="num">{money(t.amount)}</td></tr>))
                : <tr className="empty"><td colSpan={3}>No transactions yet.</td></tr>}
            </tbody></table></>)}
          {tab === 'summary' && s && (
            <div className="cards">
              {[['Sales', money(s.today.salesTotal)], ['Deals', s.today.salesCount], ['Purchases', money(s.today.purchases)],
                ['Expenses', money(s.today.expenses)], ['Profit', money(s.today.netProfit)], ['Net cash', money(s.today.netCash)]]
                .map(([k, v]) => <div className="card" key={k}><span>{k}</span><strong>{v}</strong></div>)}
            </div>)}
        </section>
      </main>
      <footer className="footnote">Assignment 03 → 04 · Advanced Web Technologies · Awaaz on Next.js</footer>
    </>
  );
}
