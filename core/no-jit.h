/* PCRE2 can turn a regex into machine code, which is not possible in WebAssembly. The
 * package that builds it turns that on for every system, and has no option for this.
 * build.sh includes this file before all others, which turns it off again. */
#undef SUPPORT_JIT
