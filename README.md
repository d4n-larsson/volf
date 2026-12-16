# <img src="web/public/icon.svg" width="40" alt=""> volf

Collects data from a FoxESS H3 Smart inverter over Modbus TCP and 15-minute spot prices into
PostgreSQL, and serves an API (volf, port 8090) and a dashboard (web, port 8080).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png">
  <img src="docs/screenshot-light.png" alt="The dashboard's overview: solar, house, grid and battery now, the price, today's cost, the power flowing between them, and the cheapest hours">
</picture>

<sub>The overview, with example values.</sub>

## Run

```bash
cp .env.example .env    # set VOLF_INVERTER_HOST and VOLF_DB_PASSWORD
docker compose up -d --build
docker compose run --rm volf probe   # read the inverter once
```

## Rates

The cost is the spot price plus the rates in `.env` (kr/kWh before VAT, VAT in percent). A rate
that changes from a given day is stored with that day, so earlier days keep their price:

```bash
docker compose run --rm volf rate energy_tax 2027-01-01 0.362
docker compose run --rm volf rates                 # every dated rate
docker compose run --rm volf rate remove energy_tax 2027-01-01
```

Names: `supplier_markup`, `energy_tax`, `grid_fee`, `grid_peak_fee`, `vat_percent`,
`export_markup`. Before a name's first dated rate, its setting in `.env` applies.

## Deploy

The server keeps a bare repo at `~/git/volf.git` (the `server` remote) and a checkout at
`~/apps/volf`, where the stack runs as above. Pushing `main` deploys: the
[post-receive hook](deploy/post-receive) pulls the checkout and rebuilds, with the output shown in
your push.

```bash
git push server main
```

One-time setup on the server, after cloning the bare repo into `~/apps/volf` and adding `.env`:

```bash
ln -sf ~/apps/volf/deploy/post-receive ~/git/volf.git/hooks/post-receive
```

Only change the server checkout through pushes; local commits there stop `git pull --ff-only` and
every later deploy fails. The database lives in the `volf_data` volume.

## Backups

[deploy/backup.sh](deploy/backup.sh) runs on the machine that keeps the backups and copies the
database from the server as `volf-YYYY-MM-DD.dump` (pg_dump's custom format), keeping the newest 30:

```bash
deploy/backup.sh ~/backup/volf
```

It connects to the ssh host `volf-backup`: a key of its own, without a passphrase, that the server
lets run nothing but the dump. One-time setup:

```bash
ssh-keygen -t ed25519 -N "" -C volf-backup -f ~/.ssh/volf_backup_ed25519
```

On the server, a line in `~/.ssh/authorized_keys` (with the new public key):

```text
command="cd ~/apps/volf && docker compose exec -T db pg_dump -U volf -Fc volf",no-port-forwarding,no-X11-forwarding,no-agent-forwarding,no-pty,no-user-rc ssh-ed25519 AAAA... volf-backup
```

Here, in `~/.ssh/config`: a `Host volf-backup` with the server's address, user and
`IdentityFile ~/.ssh/volf_backup_ed25519`. Run it daily with a systemd user timer
(`Persistent=true` catches up on a day the machine was off).

To restore, into an empty database of the stack:

```bash
docker compose exec -T db pg_restore -U volf -d volf --clean --if-exists --no-owner < volf-YYYY-MM-DD.dump
```

## Test

```bash
vo test src/main.vo             # the collector and API
(cd web && npm test)            # the client's logic
```
