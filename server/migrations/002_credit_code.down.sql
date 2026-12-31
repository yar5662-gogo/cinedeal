-- Only remove this version's guard; never rewrite type or offer data.
DROP TRIGGER guard_credit_code ON cinedeal.deal_types;
DROP FUNCTION cinedeal.guard_credit_code();
