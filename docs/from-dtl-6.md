# Change from DTL 6 to DTL 7

DTL 7 has a new core. All languages that have a DTL package use the same core. `apply()`,
`new DTL()` and `add_helpers()` operate as before, but some expressions have a different
result.

## Before you start

**Run your transforms with DTL 6 and with DTL 7, and compare the results.** Use real data.
`validate()` finds expressions that are now an error. It cannot find expressions that have a
different result.

You can install the two versions at the same time:

```sh
npm install dtl-js@7 dtl6@npm:dtl-js@6
```

## Expressions that are different

The vast majority of DTL is unchanged, but there are some edge cases that you may need to know about.
These are primarily things that were not meant to work in previous versions, yet did due to implementation
details, bugs, or accidental JavaScript behavior slipping through. We provide them here to assist with 
conversion.

The [specification](https://github.com/ionzero/dtl/blob/master/docs/specification.md#changes-from-dtl-60)
has the full list. Look for these first, because they give no error:

| Expression | DTL 6 | DTL 7 | Use |
| --- | --- | --- | --- |
| `"9" >= 18` | `false` | `true`, because it compares text | `num("9") >= 18` |
| `"a" + "b"` | `ab` | `undefined` | `"a" & "b"` |
| `$list.length` | The number of items | `undefined` | `length($list)` |
| `true == 1` | `true` | `false` | `$value` as the condition |

The first difference is the most important. All values from forms and CSV files are text.

## Options and functions that are different

| DTL 6 | DTL 7 |
| --- | --- |
| The commands `dtl` and `dtlr` | They are in [ionzero/dtl](https://github.com/ionzero/dtl#the-commands). They do not use Node |
| `return_bignumbers` | Use `bigint: true` for whole numbers, or `apply_json()` for all digits |
| `wants_options` in a helper | Use `wants_call`. It has the context, and it can run transforms |
| `preserve_bytes` | Not available. A result is always a copy, and bytes are always a `Uint8Array` |
| `keyfilter`, `transform_extractor`, `transform_quoter`, `expression_parser` | Not available |
| `use_bignumber` | Not necessary. Numbers are always exact |
| Functions for the expression cache | Not necessary. DTL always keeps the expressions that it knows |
| Files in the package, for example `dtl-js/src/js/lib/DTL.js` | Use only `dtl-js` and `dtl-js/inline` |

If you use an option that is not available, DTL gives an error that tells you what to do.

DTL 7 uses WebAssembly. Thus you cannot use it in a program that runs JavaScript but not
WebAssembly, for example in functions on a MongoDB server. DTL 6 stays available for this.

## Speed

DTL 6 reads JavaScript objects directly. DTL 7 must copy them to WebAssembly first. Thus
DTL 6 is faster for small transforms, and for simple expressions on large lists. DTL 7 is
faster for more complex expressions, and when you use `prepare()`.
