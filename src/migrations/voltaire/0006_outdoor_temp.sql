-- Outdoor temperature per hour, measured by SMHI (weather.vo).
create table outdoor_temp (
    ts timestamptz primary key,
    temp_c float8 not null,
    station integer not null,
    station_name text not null
);
