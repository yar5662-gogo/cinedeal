-- M3-03: the API role must already exist. Never grant access to base schemas.
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='cinedeal_app' AND rolcanlogin
    AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls))
 OR has_database_privilege('cinedeal_app',current_database(),'CREATE')
 OR has_schema_privilege('cinedeal_app','public','CREATE')
 OR has_schema_privilege('cinedeal_app','cinedeal','USAGE,CREATE')
 OR has_schema_privilege('cinedeal_app','cinedeal_meta','USAGE,CREATE')
 OR pg_has_role('cinedeal_app',current_user,'MEMBER')
 THEN RAISE EXCEPTION 'Check application role privileges'; END IF;
END $guard$;

CREATE SCHEMA cinedeal_api;
REVOKE ALL ON SCHEMA cinedeal_api FROM PUBLIC, cinedeal_app;

CREATE VIEW cinedeal_api.cinemas WITH (security_barrier=true) AS
 SELECT code::text,name::text,brand::text,city::text,district::text
 FROM cinedeal.cinemas WHERE is_active AND city=U&'\53F0\4E2D\5E02';

-- Mirror visible_prices() for today without granting EXECUTE or base table access.
CREATE VIEW cinedeal_api.deals WITH (security_barrier=true) AS
 SELECT d.id,c.code::text AS cinema,c.name::text AS cinema_name,c.district::text,
        t.code::text AS type,d.title::text,d.conditions::text,p.original_price AS original,
        d.price,p.original_price-d.price AS savings,d.day_type,d.identity_type,
        d.source_url::text,d.checked_at,coalesce(nullif(btrim(d.validity_note),''),'See source') AS validity_note
 FROM cinedeal.deals d JOIN cinedeal.cinemas c ON c.id=d.cinema_id
 JOIN cinedeal.deal_types t ON t.id=d.deal_type_id
 JOIN cinedeal.ticket_prices p ON p.cinema_id=c.id AND p.ticket_format=d.ticket_format
 CROSS JOIN (SELECT (now() AT TIME ZONE 'Asia/Taipei')::date AS today) clock
 WHERE c.is_active AND c.city=U&'\53F0\4E2D\5E02' AND t.is_active AND t.code<>'credit'
 AND d.ticket_format='2d' AND d.status='approved' AND d.publish_at<=now()
 AND d.price<=p.original_price AND daterange(p.effective_from,p.effective_to,'[]') @> clock.today
 AND (d.starts_on IS NULL OR d.starts_on<=clock.today)
 AND (d.ends_on IS NULL OR d.ends_on>=clock.today);

CREATE VIEW cinedeal_api.deal_types WITH (security_barrier=true) AS
 SELECT t.code::text,t.name::text,t.sort_order FROM cinedeal.deal_types t
 WHERE EXISTS (SELECT FROM cinedeal_api.deals d WHERE d.type=t.code);

REVOKE ALL ON ALL TABLES IN SCHEMA cinedeal_api FROM PUBLIC, cinedeal_app;
GRANT USAGE ON SCHEMA cinedeal_api TO cinedeal_app;
GRANT SELECT ON cinedeal_api.cinemas,cinedeal_api.deals,cinedeal_api.deal_types TO cinedeal_app;
