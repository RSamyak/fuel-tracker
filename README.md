# Fuel

A log of fill-ups, one vehicle to a book.  It is at [rsamyak.github.io/fuel-tracker](https://rsamyak.github.io/fuel-tracker/).

Connect the private repo from Settings.  The sample data is [fuel-tracker-template-data](https://github.com/RSamyak/fuel-tracker-template-data).

Made from [kaystandard-template-app-lekha](https://github.com/RSamyak/kaystandard-template-app-lekha).  The app is `app/`; the frame, sync, and parts are `lib/`.

## Records

`<vehicle>/log/<device>/<yyyy-mm>.jsonl`

A fill is a whole new version of its entry.  Removing one writes `void`.  The vehicle's units are an event too.

## Test

```sh
node --test
python3 -m http.server -b 127.0.0.1
```
