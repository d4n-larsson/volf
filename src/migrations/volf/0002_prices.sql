-- Spot prices per interval (quarter hours since the day-ahead market's switch in October 2025).
create table prices (
    start timestamptz primary key,
    stop timestamptz not null,
    sek_per_kwh float8 not null
);
