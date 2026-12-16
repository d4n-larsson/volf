-- battery_c was the battery's control board (BMS), not its cells: keep it under that name, and
-- add the coolest and warmest cell and the state of health. Earlier rows have none of these (NULL).
alter table samples rename column battery_c to bms_c;
alter table samples add column cell_min_c float8, add column cell_max_c float8, add column soh integer;
