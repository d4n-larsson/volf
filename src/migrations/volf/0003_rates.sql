-- Rates with the day they apply from (rates.vo): kr/kWh before VAT, VAT in percent.
create table rates (
    name text not null,
    valid_from date not null,
    value float8 not null,
    primary key (name, valid_from)
);
