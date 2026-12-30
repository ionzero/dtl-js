// Checks index.d.ts. `npm run check-types` reads this, but it never runs. A line
// after @ts-expect-error has to be a mistake.

import DTL from 'dtl-js';
import inline from 'dtl-js/inline';

const engine = new DTL({ timezone: 'UTC', time_limit_ms: 100, regex_time_limit_ms: null });
engine.add_helpers({
    simple: (value: number) => value * 2,
    by_type: { aliases: ['other'], string: (text: string) => text, 'array,object': () => 1 },
    with_call: { wants_call: true, '*': (call, item) => call.transform(item, call.context.next) },
});
const json: string | undefined = engine.apply_json([1], { out: '(: $. :)' }, 'out');
const prepared: DTL.Prepared = DTL.prepare({ a: 1 });
DTL.apply(DTL.host_control({ prepared }), '(: $prepared.a :)', null, { context: json });
inline.apply(1, '(: 1 :)');

const report: DTL.Report = DTL.validate('(: 1 :)');
const line: number | undefined = report.errors[0]?.line;

try {
    engine.apply(line, '(: 1 + :)');
} catch (error) {
    if (error instanceof DTL.Error && error.code === 'parse') {
        console.log(error.message, DTL.version);
    }
}

// @ts-expect-error
new DTL({ time_limit: 1 });
// @ts-expect-error
engine.add_helpers({ wrong: { text: () => 1 } });
// @ts-expect-error
DTL.apply();
