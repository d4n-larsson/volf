-- Expected solar power per quarter hour (solar.vo), by the quarter's start.
create table solar_forecast (
    start timestamptz primary key,
    pv_w float8 not null
);
