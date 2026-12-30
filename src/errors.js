// Why a transform did not give a result. `code` says what kind of problem it is:
//
//   parse             an expression is malformed
//   regex             a regex is malformed
//   regex_failed      PCRE2 could not match a regex
//   regex_time_limit  a regex match took too long
//   time_limit        the run took too long
//   too_deep          transforms or data are nested too deep
//   too_large         a transform made too much data
//   unknown_helper    a transform used a helper that does not exist
//   timezone          the time zone in the options is unknown
//   tetchy            tetchy mode refused something
//   internal          a mistake in DTL
//
// An exception from a helper of yours is not one of these. It comes out of apply() as
// it is.
export class DTLError extends Error {
    constructor(code, message) {
        super(message);
        this.name = 'DTLError';
        this.code = code;
    }
}
