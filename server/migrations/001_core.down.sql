-- Empty baseline only. Lock before testing so no rows can arrive mid-check.
SET LOCAL search_path = cinedeal, pg_catalog;
LOCK TABLE cinedeal.cinemas, cinedeal.ticket_prices, cinedeal.deal_types,
 cinedeal.deals, cinedeal.banks, cinedeal.credit_cards, cinedeal.deal_credit_cards,
 cinedeal.admin_users, cinedeal.deal_revisions IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
 IF EXISTS(SELECT FROM cinemas) OR EXISTS(SELECT FROM ticket_prices)
 OR EXISTS(SELECT FROM deal_types) OR EXISTS(SELECT FROM deals)
 OR EXISTS(SELECT FROM banks) OR EXISTS(SELECT FROM credit_cards)
 OR EXISTS(SELECT FROM deal_credit_cards) OR EXISTS(SELECT FROM admin_users)
 OR EXISTS(SELECT FROM deal_revisions) THEN
   RAISE EXCEPTION 'Baseline contains data' USING ERRCODE='CD001';
 END IF;
END $$;
DROP FUNCTION visible_prices(date);
DROP VIEW eligible_cards;
DROP TABLE deal_revisions, deal_credit_cards, credit_cards, banks,
 deals, deal_types, ticket_prices, cinemas, admin_users;
DROP FUNCTION touch(), guard_links(), record_change(), immutable_history();
DROP DOMAIN label, source_link, format_code;
DROP SCHEMA cinedeal;
-- Keep the shared extension and migration ledger.
