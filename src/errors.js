// `key` is a message id from src/i18n.js; the error handler translates it for the request's language.
class HttpError extends Error {
  constructor(status, key, vars = {}) {
    super(key);
    this.status = status;
    this.key = key;
    this.vars = vars;
  }
}

module.exports = { HttpError };
