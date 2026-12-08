# api-drift-watch

Finds out when an outside JSON API changes a field your code reads, before your users do.

You list the fields your code reads from each API (a **contract**). `api-drift-watch` calls each
API and compares. When a field was renamed and the fix is safe, it can rewrite your code. Anything
riskier (a removed field, a changed type, an unclear rename) is reported for a person to look at.

No dependencies. Needs Node 18 or newer.

## Install

```bash
npm install --save-dev api-drift-watch
```

## Write a contract file

Save this as `api-contracts.js` in your project:

```js
module.exports = [
  {
    id: "open-meteo-forecast",            // also the fixture file name
    name: "Open-Meteo Forecast",
    url: "https://api.open-meteo.com/v1/forecast?latitude=52.52&longitude=13.41&current=temperature_2m",
    usedBy: ["src/weather.js"],           // files that read this API, relative to --root
    fields: {
      "current": "object",
      "current.time": "string",
      "current.temperature_2m": "number"
    }
  }
];
```

Field format:

| Write | Meaning |
|---|---|
| `"a.b"` | nested key |
| `"a[]"` | every item of array `a` (`"[]"` when the response itself is an array) |
| `"number"`, `"string"`, `"boolean"`, `"array"`, `"object"`, `"null"` | the type you expect |
| `"number\|null"` | either type |
| `"?string"` | optional: you get a warning, not a failure, if it disappears |

## Run it

```bash
npx api-drift-watch                     # check the live APIs, print a report
npx api-drift-watch --apply             # also rewrite source files for safe renames
npx api-drift-watch --update-baseline   # remember today's response shapes, to report new fields later
npx api-drift-watch --fixtures DIR      # read DIR/<api-id>.json instead of calling the APIs
npx api-drift-watch --help              # every option
```

Exit code is `0` when every API matches and `1` when a field your code needs is gone or changed
type. An API that can't be reached is reported but doesn't fail the run.

## Run it every day with GitHub Actions

```yaml
on:
  schedule:
    - cron: "41 5 * * *"
jobs:
  watch:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npx api-drift-watch --report "$RUNNER_TEMP/report.md"
```

[This repository's workflow](../../.github/workflows/api-watch.yml) goes further: it applies safe
fixes, runs the tests and opens a pull request, or opens an issue when a person has to look.

## Use it from code

The checker has no file or network code, so it also runs in the browser.

```js
const Drift = require("api-drift-watch");

const result = Drift.check(contract, responseJson);
// result.status: "ok", "warn" or "broken"
// result.missing, result.typeChanged, result.warnings, result.added
```

## License

MIT
