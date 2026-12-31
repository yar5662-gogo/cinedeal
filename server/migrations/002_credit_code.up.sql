-- Existing 001 databases may already have renamed a linked type. Never guess
-- which type to restore; stop and require an explicit data review.
LOCK TABLE cinedeal.deal_types, cinedeal.deals, cinedeal.deal_credit_cards
 IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
 IF EXISTS (
   SELECT 1 FROM cinedeal.deal_credit_cards dc
   JOIN cinedeal.deals d ON d.id = dc.deal_id
   JOIN cinedeal.deal_types t ON t.id = d.deal_type_id
   WHERE t.code <> 'credit'
 ) THEN
   RAISE EXCEPTION 'Review non-credit deals with card links before upgrading'
     USING ERRCODE = 'CD003';
 END IF;
END $$;

CREATE FUNCTION cinedeal.guard_credit_code() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'Reserved credit code: edit the display name instead'
   USING ERRCODE = 'CD002';
END $$;

CREATE TRIGGER guard_credit_code BEFORE UPDATE ON cinedeal.deal_types
 FOR EACH ROW WHEN ((OLD.code = 'credit') IS DISTINCT FROM (NEW.code = 'credit'))
 EXECUTE FUNCTION cinedeal.guard_credit_code();
