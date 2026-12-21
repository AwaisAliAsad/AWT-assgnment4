/**
 * End-to-end message orchestration.
 *
 *   voice note ──► transcribe ──► understand ──► clarify? ──► execute
 *                                                   │             │
 *                                                   └──► question │
 *                                                                 ▼
 *                                              reply text ──► speak ──► WhatsApp
 *
 * Channel adapters call `handleMessage` and are responsible only for getting
 * the audio in and the reply out.
 */
import config from '../config.js';
import logger from '../util/logger.js';
import { transcribe } from './stt.js';
import { synthesize } from './tts.js';
import { understand } from '../nlu/index.js';
import { execute, resolveProduct, aggregate } from '../domain/engine.js';
import { WRITE_INTENTS } from '../domain/intents.js';
import { renderResult, render, summarise } from './replies.js';
import {
  missingSlots, buildPending, buildConfirmation, mergeAnswer,
  supersedesPending, isYes, isNo, CONFIRM_THRESHOLD, MAX_ATTEMPTS,
} from './clarify.js';

/** Intents answered directly, without touching the books. */
const CONVERSATIONAL = {
  greeting: 'greeting',
  help: 'help',
  unknown: 'not_understood',
};

/** The last price this product sold for, so we need not ask again. */
function knownPriceFor(ctx, slots) {
  if (!slots.product) return null;
  const product = resolveProduct(ctx, slots, { create: false });
  return product?.sale_price ?? null;
}

function replyFor(ctx, result) {
  const extra = {};
  if (result.type === 'expense_recorded') {
    extra.todayExpense = aggregate(ctx, 'today').expenses;
  }
  return renderResult(result, { language: ctx.language, currency: config.currency, ...extra });
}

/**
 * Run one inbound message all the way through.
 *
 * @param {object} input
 * @param {object} input.store     storage driver
 * @param {string} input.channel   'twilio' | 'meta' | 'simulator'
 * @param {string} input.waId      sender identity
 * @param {Buffer} [input.audio]   voice note bytes
 * @param {string} [input.text]    text message, or a client-side transcript
 * @returns {Promise<{text:string, voice:object|null, meta:object}>}
 */
export async function handleMessage(input) {
  const { store, channel = 'simulator', waId, audio, text, mimeType, filename } = input;
  const started = Date.now();
  const business = store.getOrCreateBusiness(channel, waId);

  /* 1 ─ speech to text ------------------------------------------------- */
  const transcript = await transcribe({
    audio, text, mimeType, filename,
    languageHint: input.languageHint,
    provider: input.sttProvider,
  });

  const ctx = { store, business, language: business.language ?? 'ur' };

  if (!transcript.text) {
    const out = render('not_understood', {}, ctx.language);
    return finish(ctx, { text: out, transcript, meta: { reason: 'empty_transcript' }, started, input });
  }

  store.logMessage({
    business_id: business.id,
    direction: 'in',
    kind: audio ? 'voice' : 'text',
    text: transcript.text,
    language: transcript.language,
  });

  /* 2 ─ understanding --------------------------------------------------- */
  const knownProducts = store.listProducts(business.id);
  const understanding = await understand(transcript.text, { knownProducts });
  ctx.language = understanding.language ?? ctx.language;
  if (understanding.language && understanding.language !== business.language) {
    store.updateBusiness(business.id, { language: understanding.language });
    business.language = understanding.language;
  }

  /* 3 ─ an unanswered question takes priority --------------------------- */
  const pending = store.getPending(business.id);
  if (pending) {
    const resolved = await resolvePending(ctx, pending, understanding, transcript.text);
    if (resolved) {
      return finish(ctx, { ...resolved, transcript, understanding, started, input });
    }
    store.setPending(business.id, null); // superseded by a new instruction
  }

  /* 4 ─ conversational intents ------------------------------------------ */
  if (CONVERSATIONAL[understanding.intent]) {
    const out = render(CONVERSATIONAL[understanding.intent], {}, ctx.language);
    return finish(ctx, {
      text: out, transcript, understanding, started, input,
      meta: { intent: understanding.intent, executed: false },
    });
  }

  /* 5 ─ do we have everything we need? ---------------------------------- */
  const missing = missingSlots(understanding.intent, understanding.slots, {
    knownPrice: knownPriceFor(ctx, understanding.slots),
  });

  if (missing.length) {
    const next = buildPending(understanding.intent, understanding.slots, missing, { language: ctx.language });
    store.setPending(business.id, next);
    const out = render(next.question, { product: understanding.slots.product }, ctx.language);
    return finish(ctx, {
      text: out, transcript, understanding, started, input,
      meta: { intent: understanding.intent, executed: false, asked: next.asked },
    });
  }

  /* 6 ─ low confidence: confirm before writing anything ------------------ */
  if (understanding.confidence < CONFIRM_THRESHOLD && WRITE_INTENTS.has(understanding.intent)) {
    const next = buildConfirmation(understanding.intent, understanding.slots, { language: ctx.language });
    store.setPending(business.id, next);
    const out = render('confirm_action', {
      summary: summarise(understanding.intent, understanding.slots, ctx.language, config.currency),
    }, ctx.language);
    return finish(ctx, {
      text: out, transcript, understanding, started, input,
      meta: { intent: understanding.intent, executed: false, asked: 'confirm' },
    });
  }

  /* 7 ─ execute ---------------------------------------------------------- */
  const result = execute(ctx, understanding.intent, understanding.slots);
  const reply = replyFor(ctx, result);
  return finish(ctx, {
    text: reply.text, transcript, understanding, result, started, input,
    meta: { intent: understanding.intent, executed: true, resultType: result.type },
  });
}

/**
 * Handle a message that arrives while a question is outstanding.
 * @returns {Promise<object|null>} null when the new message supersedes the question.
 */
async function resolvePending(ctx, pending, understanding, rawText) {
  const { store, business } = ctx;

  if (supersedesPending(pending, understanding, rawText)) return null;

  /* --- awaiting a yes / no --- */
  if (pending.kind === 'confirm') {
    if (isNo(rawText)) {
      store.setPending(business.id, null);
      return { text: render('confirm_cancelled', {}, ctx.language), meta: { intent: pending.intent, executed: false, cancelled: true } };
    }
    if (isYes(rawText)) {
      store.setPending(business.id, null);
      const result = execute(ctx, pending.intent, pending.slots);
      const reply = replyFor(ctx, result);
      return { text: reply.text, result, meta: { intent: pending.intent, executed: true, confirmed: true, resultType: result.type } };
    }
    // Neither: treat the message as a correction of the slots and re-confirm.
    const slots = mergeAnswer({ ...pending, asked: null }, understanding);
    const next = buildConfirmation(pending.intent, slots, { language: ctx.language, attempts: pending.attempts + 1 });
    if (next.attempts >= MAX_ATTEMPTS) {
      store.setPending(business.id, null);
      return { text: render('gave_up', {}, ctx.language), meta: { intent: pending.intent, executed: false, gaveUp: true } };
    }
    store.setPending(business.id, next);
    return {
      text: render('confirm_action', { summary: summarise(pending.intent, slots, ctx.language, config.currency) }, ctx.language),
      meta: { intent: pending.intent, executed: false, asked: 'confirm' },
    };
  }

  /* --- awaiting a missing slot --- */
  const slots = mergeAnswer(pending, understanding);
  const stillMissing = missingSlots(pending.intent, slots, {
    knownPrice: knownPriceFor(ctx, slots),
  });

  if (!stillMissing.length) {
    store.setPending(business.id, null);
    const result = execute(ctx, pending.intent, slots);
    const reply = replyFor(ctx, result);
    return { text: reply.text, result, meta: { intent: pending.intent, executed: true, clarified: true, resultType: result.type } };
  }

  const attempts = pending.attempts + 1;
  if (attempts >= MAX_ATTEMPTS) {
    store.setPending(business.id, null);
    return { text: render('gave_up', {}, ctx.language), meta: { intent: pending.intent, executed: false, gaveUp: true } };
  }

  const next = buildPending(pending.intent, slots, stillMissing, { attempts, language: ctx.language });
  store.setPending(business.id, next);
  return {
    text: render(next.question, { product: slots.product }, ctx.language),
    meta: { intent: pending.intent, executed: false, asked: next.asked },
  };
}

/** Log the outbound message, synthesise a voice reply, and shape the response. */
async function finish(ctx, { text, transcript, understanding, result, meta = {}, started, input }) {
  const { store, business } = ctx;

  store.logMessage({
    business_id: business.id,
    direction: 'out',
    kind: 'text',
    text,
    language: ctx.language,
    intent: meta.intent ?? understanding?.intent ?? null,
  });

  const wantsVoice = input?.wantVoice !== false;
  const voice = wantsVoice ? await synthesize(text, { language: ctx.language }) : null;

  const payload = {
    text,
    voice,
    meta: {
      businessId: business.id,
      language: ctx.language,
      transcript: transcript?.text ?? '',
      sttProvider: transcript?.provider ?? null,
      nluEngine: understanding?.engine ?? null,
      confidence: understanding?.confidence ?? null,
      slots: understanding?.slots ?? null,
      result: result ? { type: result.type, warnings: result.warnings } : null,
      elapsedMs: Date.now() - started,
      ...meta,
    },
  };
  logger.info(`[${business.wa_id}] "${payload.meta.transcript}" -> ${payload.meta.intent ?? 'n/a'}`
    + ` (${payload.meta.confidence?.toFixed?.(2) ?? '-'}) ${payload.meta.elapsedMs}ms`);
  return payload;
}

export default handleMessage;
