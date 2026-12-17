-- Outdoor temperature forecast per hour (Open-Meteo, solar.vo), and snow depth once a day measured
-- by SMHI (weather.vo).
create table temp_forecast (
    start timestamptz primary key,
    temp_c float8 not null
);

create table snow_depth (
    ts timestamptz primary key,
    depth_m float8 not null,
    station integer not null,
    station_name text not null
);
