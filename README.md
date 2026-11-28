# Fuel

A log of fill-ups, one vehicle to an account.  It is at [rsamyak.github.io/fuel-tracker](https://rsamyak.github.io/fuel-tracker/).

Connect the private repo from Settings.  The sample data is [fuel-tracker-template-data](https://github.com/RSamyak/fuel-tracker-template-data).

Made from [kaystandard-template-app-lekha](https://github.com/RSamyak/kaystandard-template-app-lekha).  The app is `app/`; the shell, sync, and parts are `lib/`.

## Records

```
<vehicle>/account.json    name, lock, and units: distance, volume, currency
<vehicle>/<yyyy>.json     that year's fills, in the order driven
```

A fill is `{ id, date, odometer, volume, amount, brand, location, full, gap }`.  Editing changes it in place; removing deletes it.  The git log is the history.

## Test

```sh
node --test
python3 -m http.server -b 127.0.0.1
```
