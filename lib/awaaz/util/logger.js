import config from '../config.js';

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const active = LEVELS[config.logLevel] ?? LEVELS.info;

const stamp = () => new Date().toISOString().slice(11, 23);
const emit = (level, icon, args) => {
  if (LEVELS[level] > active) return;
  console[level === 'debug' ? 'log' : level](`${stamp()} ${icon}`, ...args);
};

export const logger = {
  error: (...a) => emit('error', '[ERR ]', a),
  warn: (...a) => emit('warn', '[WARN]', a),
  info: (...a) => emit('info', '[INFO]', a),
  debug: (...a) => emit('debug', '[DBG ]', a),
};

export default logger;
