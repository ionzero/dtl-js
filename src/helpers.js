// Reading the definitions that add_helpers() takes:
//
//   {
//       price_of: {
//           meta: { ... },                   // documentation, which DTL does not use
//           aliases: ['cost_of'],
//           wants_call: true,                // the functions get a Call first
//           'string,number': function ...,   // for these types of first argument
//           '*': function ...,               // for all others
//       },
//       now_ish: function ...                // short for { '*': function ... }
//   }

const NOT_TYPES = ['meta', 'aliases', 'wants_call'];

// Parts of a definition that DTL 6 had, and what to do about it.
const REMOVED = {
    wants_options: 'use wants_call, which has the context and can run transforms',
    coerce: 'convert the arguments in the function',
};

// Gives a list with one entry for each function: its names, the types it is for, the
// function, and whether it wants a Call.
export function read_helpers(definitions) {
    const result = [];
    for (const [name, given] of Object.entries(definitions)) {
        const helper = typeof given === 'function' ? { '*': given } : given;
        if (typeof helper !== 'object' || helper === null) {
            throw new TypeError(`the helper ${name} must be a function or an object`);
        }
        const names = [name, ...(helper.aliases ?? [])];
        const wants_call = helper.wants_call === true;
        for (const [key, definition] of Object.entries(helper)) {
            if (NOT_TYPES.includes(key)) {
                continue;
            }
            if (Object.hasOwn(REMOVED, key)) {
                throw new TypeError(`the helper ${name} has ${key}: ${REMOVED[key]}`);
            }
            if (typeof definition !== 'function') {
                throw new TypeError(`the helper ${name} must have a function for ${key}`);
            }
            result.push({ names, types: read_types(key), definition, wants_call });
        }
    }
    return result;
}

function read_types(key) {
    const types = [];
    for (const part of key.split(',')) {
        const type = part.trim();
        // This is what DTL 5 called them.
        types.push(type === 'buffer' ? 'bytes' : type);
    }
    return types;
}
