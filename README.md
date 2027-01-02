# DTL for JavaScript

[Website](https://getdtl.org) | [The language](https://github.com/ionzero/dtl) |
[Helpers](https://github.com/ionzero/dtl/blob/master/docs/helpers.md) |
[Bug reports](https://github.com/ionzero/dtl/issues) |
[Live help (Discord)](https://discord.gg/ECA4H3PuAE)

DTL, short for Data Transformation Language, is a versatile tool ideal for managing and
transforming structured data, especially from sources like NoSQL databases and APIs. It
seamlessly integrates into your JavaScript projects, whether you're working in Node.js or
directly in the browser.

Whether you need something as simple as **JSON templating**, more complex tasks like
**format conversion**, or **intricate data restructuring**, DTL stands out as an invaluable
resource. If your work involves manipulating structured data, and what development doesn't,
DTL offers an efficient and easy to understand toolset to help you.

**Do you use DTL 6?** Read [Change from DTL 6 to DTL 7](docs/from-dtl-6.md) first. Some
expressions have a different result in DTL 7.

## What DTL looks like

DTL looks like JSON and has a very familiar syntax:

```json
{
    "out": {
        "name": "(: $first_name & ' ' & $last_name :)",
        "order_total": "(: $order_subtotal + $tax_amt :)",
        "origin": "Import from legacy database",
        "address": {
            "street": "(: $address1 :)",
            "unit": "(: $address2 :)",
            "city": "(: $addr_city :)",
            "state": "(: $addr_state :)",
            "postal": "(: $addr_zip :)"
        }
    }
}
```

- `name` puts `$first_name` and `$last_name` together, with a space between them.
- `order_total` does some simple math.
- `origin` is not in happy tags, `(:` and `:)`. Thus DTL copies it as it is.
- `address` is an object with more expressions. The transform mirrors the output that you
  want.

## There is no step 3

1. **Create your transform.** Define how you want your output data to look.
2. **Call `DTL.apply()`** with your data and the transform.

And that's it. There is no step 3.

```sh
npm install dtl-js
```

```js
const DTL = require('dtl-js');          // or: import DTL from 'dtl-js';

const input = {
    first_name: 'John',
    last_name: 'Doe',
    order_subtotal: 100,
    tax_amt: 20,
    address1: '123 Main St',
    addr_city: 'Springfield',
};

const transforms = {
    out: {
        name: "(: $first_name & ' ' & $last_name :)",
        order_total: '(: $order_subtotal + $tax_amt :)',
        address: '(: $. -> format_address :)',
    },
    format_address: {
        street: '(: $address1 :)',
        city: '(: $addr_city :)',
    },
};

console.log(DTL.apply(input, transforms));
// {
//   name: 'John Doe',
//   order_total: 120,
//   address: { street: '123 Main St', city: 'Springfield' }
// }
```

For one value, the transform can be one expression:

```js
DTL.apply({ price: 2.5, quantity: 4 }, '(: $price * $quantity :)');   // 10
```

[Learn DTL in ten minutes](https://github.com/ionzero/dtl#learn-dtl-in-ten-minutes) shows
you the full language.

## Use DTL in a browser

If you use Vite or webpack, `import DTL from 'dtl-js'` is all that is necessary. The browser
then downloads the file `dtl.wasm`. 

If you do not use a bundler, or if your bundler gives an error, use `dtl-js/inline`. This is
one file with all of DTL in it. 

```html
<script src="node_modules/dtl-js/dist/inline.js"></script>
<script>
    DTL.apply({ name: 'Ada' }, "(: 'Hello ' & $name :)");
</script>
```

DTL uses WebAssembly. If your page has a Content Security Policy, add `'wasm-unsafe-eval'` to
`script-src`. This does not permit `eval()` in JavaScript.

## The functions

| Function | Result |
| --- | --- |
| `DTL.apply(input, transforms, name, options)` | The output, as JavaScript data |
| `DTL.apply_json(input, transforms, name, options)` | The output, as JSON text with all digits |
| `DTL.validate(transforms)` | The errors in the transforms. DTL does not run them |
| `DTL.add_helpers(helpers)` | Nothing. All transforms can then use the helpers |
| `DTL.prepare(data)` | Data that DTL can use many times and converts only once |
| `DTL.host_control(data)` | Input that stays in JavaScript. DTL copies only the parts that it uses |
| `new DTL(options)` | An engine with its own helpers and options |

`name` is the transform to start with. If you do not give a name, DTL starts with `out`.

An engine has the functions `apply()`, `apply_json()`, `validate()` and `add_helpers()`:

```js
const engine = new DTL({ timezone: 'America/Denver', time_limit_ms: 1000 });
engine.apply(order, '(: $price * $quantity :)');
```

### Options

Give these options to `new DTL()` for all runs, or to `apply()` for one run.

| Option | Default | Function |
| --- | --- | --- |
| `timezone` | That of the computer | The time zone for dates, for example `America/Denver` |
| `time_limit_ms` | No limit | Stops a run that takes too much time |
| `regex_time_limit_ms` | 100 | Stops one regex match that takes too much time |
| `max_value_size` | 50 million | The largest text or bytes value, in bytes |
| `max_total_size` | 250 million | The largest amount of data in a run, in bytes |
| `depth` | 50 | How many transforms can be in each other |
| `tetchy` | `false` | Gives an error when DTL cannot use a value |
| `bigint` | `false` | Gives very large whole numbers as `BigInt` |
| `context` | None | Data for your helpers |
| `debug` | `console.log` | The function that gets the values of the helper `debug()` |
| `warn` | `console.warn` | The function that gets warnings from dtl core if they occur |

The type definitions of the package show the other options.

**If you do not know who wrote a transform, set `time_limit_ms`.** While a transform runs, your
page or program does nothing else. Use a worker for transforms that take much time.

## Add your own helpers

A helper is a function that expressions can use:

```js
const prices = { tea: 3, coffee: 4 };

DTL.add_helpers({
    price_of: (name) => prices[name],
});

DTL.apply({ item: 'tea', count: 2 }, '(: price_of($item) * $count :)');   // 6
```

A helper can have a different function for each type of its first argument. The types are
`string`, `number`, `boolean`, `bytes`, `array`, `object`, `regex` and `undefined`. `*` is for
all other types:

```js
DTL.add_helpers({
    initials: {
        aliases: ['short_name'],
        string: (name) => name[0],
        'array,object': (names) => Object.values(names).map((name) => name[0]).join(''),
    },
});
```

If a helper must run a transform, or use the `context` option, set `wants_call` to `true`. The
first argument is then an object that lets you do this:

```js
const engine = new DTL();
engine.add_helpers({
    allowed: {
        wants_call: true,
        array: (call, items, transform) => {
            const { user } = call.context;
            return items.filter((item) => call.transform({ item, user }, transform));
        },
    },
});

const files = [{ owner: 'jay' }, { owner: 'alex' }];
const transforms = { out: "(: allowed($files '(: $item.owner == $user :)') :)" };
engine.apply({ files }, transforms, 'out', { context: { user: 'jay' } });   // [{ owner: 'jay' }]
```

A helper cannot be `async`, because an expression must have the result immediately. Get the
data first, and then call `apply()`.

## Know your data

- **Data that is not there** gives `undefined`. It is not an error.
- **Errors:** An incorrect expression, or a limit, causes a `DTL.Error`. Its `code` tells you
  the cause, for example `parse` or `time_limit`. If your helper throws an exception,
  `apply()` throws the same exception.
- **Results are always a copy.** You can change a result, and the input stays the same.
- **Numbers** are exact in DTL: `0.1 + 0.2` is `0.3`. A result becomes the nearest JavaScript
  number.
- **Bytes:** DTL accepts a `Buffer`, a `Uint8Array` or an `ArrayBuffer`. A result is always a
  `Uint8Array`. If you must have a `Buffer`, use `Buffer.from(result)`.
- **Bytes are not text.** Use `from_bytes($data 'utf8')` in an expression to get text. Other
  encodings are `hex`, `base64`, `base64url` and `latin1`.
- **Other objects** become the same data as in `JSON.stringify()`. For example, a `Date`
  becomes text.
- **Object keys that are whole numbers** always come first in a JavaScript object. `apply_json()`
  keeps the sequence of DTL.
- **Time zone data** comes from Node or the browser. If this data is old, a result can be
  different.

## Speed

This table shows the time for 100,000 rows of four fields. We used Node 22 on a small server.

| Transform | A usual call | With `host_control()` | With `prepare()` |
| --- | --- | --- | --- |
| Get one field of the last row | 88 ms | 0.03 ms | 0.01 ms |
| Examine one field of each row | 153 ms | 607 ms | 62 ms |

- Use `host_control()` if the input is large and the transform uses only a small part of it.
- Use `prepare()` if you use the same data or the same transforms many times.

## Why should I care?

- **Clarity:** DTL is purpose-built for data transformation, and only data transformation. It
  is simple to learn.
- **Portable:** Transforms are data. Store them as JSON, even in your database, and use them
  in [each language that has a DTL package](https://github.com/ionzero/dtl#get-dtl).
- **Secure:** A transform can use only the data and the helpers that you give it.
- **Stable:** DTL has been in production since 2013, and does many millions of
  transformations each day.

## Related tools

- **The `dtl` and `dtlr` commands** transform files and let you try expressions. In DTL 7, they
  are not part of this package. Get them from [ionzero/dtl](https://github.com/ionzero/dtl#the-commands).
- **Your editor:** [dtl-highlighters](https://github.com/ionzero/dtl-highlighters) has colors and snippets
  for VS Code, Sublime Text, TextMate and Vim.

## Get help

If you want help, or if you have an idea, talk with us on the
[DTL Discord](https://discord.gg/ECA4H3PuAE). If you find a bug, please open an
[issue](https://github.com/ionzero/dtl/issues). If you want to change this package, read
[Development](docs/development.md).

## License

LGPL 2.1 or later. See [LICENSE](LICENSE).
