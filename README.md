# <img src="web/public/icon.svg" width="40" alt=""> voltaire

Collects data from a FoxESS H3 Smart inverter over Modbus TCP and 15-minute spot prices into
PostgreSQL, and serves an API (voltaire, port 8090) and a dashboard (web, port 8080).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png">
  <img src="docs/screenshot-light.png" alt="The dashboard's overview: solar, house, grid and battery now, the price, today's cost, the power flowing between them, and the cheapest hours">
</picture>

<sub>The overview, with example values.</sub>

## Run

```bash
cp .env.example .env    # set VOLTAIRE_INVERTER_HOST and VOLTAIRE_DB_PASSWORD
docker compose up -d --build
docker compose run --rm voltaire probe   # read the inverter once
```

## Rates

The cost is the spot price plus the rates in `.env` (kr/kWh before VAT, VAT in percent). A rate
that changes from a given day is stored with that day, so earlier days keep their price:

```bash
docker compose run --rm voltaire rate energy_tax 2027-01-01 0.362
docker compose run --rm voltaire rates                 # every dated rate
docker compose run --rm voltaire rate remove energy_tax 2027-01-01
```

Names: `supplier_markup`, `energy_tax`, `grid_fee`, `grid_peak_fee`, `vat_percent`,
`export_markup`. Before a name's first dated rate, its setting in `.env` applies.

## Deploy

The server keeps a bare repo at `~/git/voltaire.git` (the `server` remote) and a checkout at
`~/apps/voltaire`, where the stack runs as above. Pushing `main` deploys: the
[post-receive hook](deploy/post-receive) pulls the checkout and rebuilds, with the output shown in
your push.

```bash
git push server main
```

One-time setup on the server, after cloning the bare repo into `~/apps/voltaire` and adding `.env`:

```bash
ln -sf ~/apps/voltaire/deploy/post-receive ~/git/voltaire.git/hooks/post-receive
```

Only change the server checkout through pushes; local commits there stop `git pull --ff-only` and
every later deploy fails. The database lives in the `voltaire_data` volume.

## Backups

[deploy/backup.sh](deploy/backup.sh) runs on the machine that keeps the backups and copies the
database from the server as `voltaire-YYYY-MM-DD.dump` (pg_dump's custom format), keeping the newest 30:

```bash
deploy/backup.sh ~/backup/voltaire
```

It connects to the ssh host `voltaire-backup`: a key of its own, without a passphrase, that the server
lets run nothing but the dump. One-time setup:

```bash
ssh-keygen -t ed25519 -N "" -C voltaire-backup -f ~/.ssh/voltaire_backup_ed25519
```

On the server, a line in `~/.ssh/authorized_keys` (with the new public key):

```text
command="cd ~/apps/voltaire && docker compose exec -T db pg_dump -U voltaire -Fc voltaire",no-port-forwarding,no-X11-forwarding,no-agent-forwarding,no-pty,no-user-rc ssh-ed25519 AAAA... voltaire-backup
```

Here, in `~/.ssh/config`: a `Host voltaire-backup` with the server's address, user and
`IdentityFile ~/.ssh/voltaire_backup_ed25519`. Run it daily with a systemd user timer
(`Persistent=true` catches up on a day the machine was off).

To restore, into an empty database of the stack:

```bash
docker compose exec -T db pg_restore -U voltaire -d voltaire --clean --if-exists --no-owner < voltaire-YYYY-MM-DD.dump
```

## Test

```bash
vo test src/main.vo             # the collector and API
(cd web && npm test)            # the client's logic
```

## Icon

`web/public/icon.svg` was generated with [svgstud.io](https://svgstud.io) and is licensed
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/); we cropped it and rounded its corners.
