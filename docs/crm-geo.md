# CRM Near me (closest-first)

Master-only `/crm/accounts` and `/crm/contacts`. Browser geolocation (with permission) sorts the list closest-first and shows distance in miles.

## Address fields (existing Inform columns)

Never ALTER `NTE_*`. Columns are probed at read time.

**Accounts (`public.nte_customer`)**

1. Ship-to: `ship_to_address1`, `ship_to_city`, `ship_to_state`, `ship_to_postal_code`, `ship_to_country`
2. Else bill-to: `bill_to_address1`, `bill_to_city`, `bill_to_state`, `bill_to_postal_code`, `bill_to_country`

**Contacts (`public.nte_contacts`)**

Customers only (`party_type = 'customer'`). Vendors are excluded from `/crm/contacts` and Near me. Query filter only — never ALTER `NTE_*`.

1. Own: `addr1`, `city`, `state`, `zip`, `country`
2. Else the linked account ship-to, else bill-to (`nte_customer_id` join)

## Distance

Great-circle (haversine) miles using mean Earth radius **3958.7613 mi**:

```
a = sin²(Δlat/2) + cos(lat1) · cos(lat2) · sin²(Δlng/2)
d = 2 · 3958.7613 · asin(min(1, √a))
```

The destination point is a **ZIP centroid** (US 5-digit, [Zippopotam](https://api.zippopotam.us)) when `ship_to_postal_code` / `bill_to_postal_code` / `zip` is present. If ZIP is missing but city+state exist, the US Census one-line geocoder is used. Street line is not a separate pin in v1 — many customers share a ZIP, so one geocode serves the group.

Rows with no usable address stay at the bottom (existing relative order). If the browser denies location, the client keeps the current name sort and does not send `sort=near`.

## Cache

Optional `public.crm_geo_cache` (`customer_id`, `contact_id`, `address_key`, `lat`, `lng`, `updated_at`). App probes `SELECT 1 … LIMIT 0` and never CREATE. Owner DDL: `app/lib/crm/schema.sql`.
