CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;
CREATE SCHEMA cinedeal;
SET LOCAL search_path=cinedeal,public;
CREATE DOMAIN label AS text CHECK (btrim(VALUE)<>'');
CREATE DOMAIN source_link AS text CHECK (VALUE ~ '^https://[^/[:space:]]+[^[:space:]]*$');
CREATE DOMAIN format_code AS text CHECK (VALUE ~ '^[a-z0-9_]+$');

CREATE TABLE cinemas (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 code label NOT NULL UNIQUE, name label NOT NULL, brand label NOT NULL,
 city label NOT NULL, district label NOT NULL, address text,
 official_url source_link NOT NULL, is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE ticket_prices (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 cinema_id bigint NOT NULL REFERENCES cinemas(id),
 ticket_format format_code NOT NULL DEFAULT '2d',
 original_price integer NOT NULL CHECK(original_price>0),
 effective_from date NOT NULL, effective_to date,
 source_url source_link NOT NULL, checked_at date NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(effective_to IS NULL OR effective_to>=effective_from),
 EXCLUDE USING gist(cinema_id WITH =, ticket_format WITH =,
   daterange(effective_from,effective_to,'[]') WITH &&)
);
CREATE TABLE deal_types (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 code label NOT NULL UNIQUE, name label NOT NULL,
 sort_order integer NOT NULL DEFAULT 0, is_active boolean NOT NULL DEFAULT true
);
CREATE TABLE deals (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 cinema_id bigint NOT NULL REFERENCES cinemas(id),
 deal_type_id bigint NOT NULL REFERENCES deal_types(id),
 ticket_format format_code NOT NULL DEFAULT '2d', title label NOT NULL,
 price integer NOT NULL CHECK(price>0), description text, conditions label NOT NULL,
 day_type text NOT NULL CHECK(day_type IN ('all','weekday','weekend')),
 identity_type text NOT NULL CHECK(identity_type IN ('all','student','general')),
 starts_on date, ends_on date, validity_note text,
 source_url source_link NOT NULL, checked_at date NOT NULL,
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','approved','archived')),
 publish_at timestamptz, archived_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(starts_on IS NULL OR ends_on IS NULL OR starts_on<=ends_on),
 CHECK((status='archived')=(archived_at IS NOT NULL)),
 CHECK(status<>'approved' OR publish_at IS NOT NULL),
 CHECK(status<>'draft' OR publish_at IS NULL),
 CHECK(status<>'approved' OR ends_on IS NULL OR (publish_at AT TIME ZONE 'Asia/Taipei')::date<=ends_on)
);
CREATE TABLE banks (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 code label NOT NULL UNIQUE, name label NOT NULL, is_active boolean NOT NULL DEFAULT true
);
CREATE TABLE credit_cards (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 bank_id bigint NOT NULL REFERENCES banks(id), code label NOT NULL, name label NOT NULL,
 is_active boolean NOT NULL DEFAULT true, UNIQUE(bank_id,code)
);
CREATE TABLE deal_credit_cards (
 deal_id bigint NOT NULL REFERENCES deals(id),
 credit_card_id bigint NOT NULL REFERENCES credit_cards(id),
 PRIMARY KEY(deal_id,credit_card_id)
);
CREATE TABLE admin_users (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 email label NOT NULL, auth_subject label NOT NULL UNIQUE,
 is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX admin_email ON admin_users(lower(btrim(email)));
CREATE TABLE deal_revisions (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 deal_id bigint NOT NULL REFERENCES deals(id),
 admin_user_id bigint NOT NULL REFERENCES admin_users(id),
 action text NOT NULL CHECK(action IN ('create','update','schedule','publish','archive','cards')),
 snapshot jsonb NOT NULL CHECK(jsonb_typeof(snapshot)='object'),
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX deals_cinema ON deals(cinema_id,ticket_format);
CREATE INDEX deals_type ON deals(deal_type_id);
CREATE INDEX deals_live ON deals(publish_at) WHERE status='approved';
CREATE INDEX card_deals ON deal_credit_cards(credit_card_id);
CREATE INDEX revision_lookup ON deal_revisions(deal_id,id DESC);
CREATE INDEX revision_actor ON deal_revisions(admin_user_id,changed_at);

CREATE FUNCTION touch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at=clock_timestamp(); RETURN NEW; END $$;
CREATE TRIGGER touch BEFORE UPDATE ON deals FOR EACH ROW EXECUTE FUNCTION touch();
CREATE TRIGGER touch BEFORE UPDATE ON cinemas FOR EACH ROW EXECUTE FUNCTION touch();
CREATE TRIGGER touch BEFORE UPDATE ON admin_users FOR EACH ROW EXECUTE FUNCTION touch();

CREATE VIEW eligible_cards AS
 SELECT dc.deal_id,dc.credit_card_id FROM deal_credit_cards dc
 JOIN credit_cards c ON c.id=dc.credit_card_id JOIN banks b ON b.id=c.bank_id
 WHERE c.is_active AND b.is_active;

-- Lock parent before card edits; replace a pair via DELETE + INSERT.
CREATE FUNCTION guard_links() RETURNS trigger LANGUAGE plpgsql SET search_path=cinedeal,pg_catalog AS $$
BEGIN
 IF TG_OP='UPDATE' THEN RAISE EXCEPTION 'replace link via delete/insert'; END IF;
 PERFORM 1 FROM deals WHERE id=coalesce(NEW.deal_id,OLD.deal_id) FOR UPDATE;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER guard BEFORE INSERT OR UPDATE OR DELETE ON deal_credit_cards
 FOR EACH ROW EXECUTE FUNCTION guard_links();

CREATE FUNCTION record_change() RETURNS trigger LANGUAGE plpgsql SET search_path=cinedeal,pg_catalog AS $$
DECLARE k bigint; actor bigint; item deals%ROWTYPE; kind text; op text; doc jsonb; prev jsonb;
BEGIN
 IF TG_TABLE_NAME='deals' THEN k=NEW.id; ELSE k=coalesce(NEW.deal_id,OLD.deal_id); END IF;
 SELECT * INTO STRICT item FROM deals WHERE id=k FOR UPDATE;
 SELECT code INTO STRICT kind FROM deal_types WHERE id=item.deal_type_id;
 IF kind='credit' AND item.status='approved' AND NOT EXISTS(SELECT FROM eligible_cards WHERE deal_id=k)
 THEN RAISE EXCEPTION 'credit needs an active card'; END IF;
 IF kind<>'credit' AND EXISTS(SELECT FROM deal_credit_cards WHERE deal_id=k)
 THEN RAISE EXCEPTION 'non-credit cannot link cards'; END IF;
 actor=nullif(current_setting('cinedeal.actor_id',true),'')::bigint;
 PERFORM 1 FROM admin_users WHERE id=actor AND is_active FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'active actor required'; END IF;
 doc=to_jsonb(item)||jsonb_build_object('card_ids',ARRAY(SELECT credit_card_id FROM deal_credit_cards WHERE deal_id=k ORDER BY 1));
 SELECT snapshot INTO prev FROM deal_revisions WHERE deal_id=k ORDER BY id DESC LIMIT 1;
 IF prev=doc THEN RETURN NULL; END IF;
 op=CASE WHEN prev IS NULL THEN 'create'
 WHEN item.status='archived' AND prev->>'status'<>'archived' THEN 'archive'
 WHEN item.status='approved' AND (prev->>'status'<>'approved' OR (prev->>'publish_at')::timestamptz IS DISTINCT FROM item.publish_at)
 THEN CASE WHEN item.publish_at>now() THEN 'schedule' ELSE 'publish' END
 WHEN TG_TABLE_NAME='deal_credit_cards' THEN 'cards' ELSE 'update' END;
 INSERT INTO deal_revisions(deal_id,admin_user_id,action,snapshot) VALUES(k,actor,op,doc);
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER revision AFTER INSERT OR UPDATE ON deals DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION record_change();
CREATE CONSTRAINT TRIGGER revision AFTER INSERT OR DELETE ON deal_credit_cards DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION record_change();
CREATE FUNCTION immutable_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'append only'; END $$;
CREATE TRIGGER protect_history BEFORE UPDATE OR DELETE OR TRUNCATE ON deal_revisions
 FOR EACH STATEMENT EXECUTE FUNCTION immutable_history();

-- Internal candidate set. API must whitelist response fields and apply day/identity filters.
CREATE FUNCTION visible_prices(view_day date DEFAULT (now() AT TIME ZONE 'Asia/Taipei')::date)
RETURNS TABLE(deal_id bigint,original integer,price integer,savings integer)
LANGUAGE sql STABLE SET search_path=cinedeal,pg_catalog AS $$
 SELECT d.id,p.original_price,d.price,p.original_price-d.price
 FROM deals d JOIN cinemas c ON c.id=d.cinema_id JOIN deal_types t ON t.id=d.deal_type_id
 JOIN ticket_prices p ON p.cinema_id=c.id AND p.ticket_format=d.ticket_format
 AND daterange(p.effective_from,p.effective_to,'[]') @> view_day
 WHERE c.city='台中市' AND d.ticket_format='2d' AND c.is_active AND t.is_active
 AND d.status='approved' AND d.publish_at<=now() AND d.price<=p.original_price
 AND (d.starts_on IS NULL OR view_day>=d.starts_on)
 AND (d.ends_on IS NULL OR view_day<=d.ends_on)
 AND (d.ends_on IS NULL OR d.ends_on>=(now() AT TIME ZONE 'Asia/Taipei')::date)
 AND (t.code<>'credit' OR EXISTS(SELECT FROM eligible_cards e WHERE e.deal_id=d.id))
$$;
