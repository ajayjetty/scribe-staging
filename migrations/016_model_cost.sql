-- What a model call cost. Tokens are what the provider reported; empty means it did not say.
-- Cost is worked out from the prices the operator set; empty means unknown, never zero by guess.
ALTER TABLE model_calls ADD COLUMN input_tokens integer;
ALTER TABLE model_calls ADD COLUMN output_tokens integer;
ALTER TABLE model_calls ADD COLUMN cost_usd numeric(12, 6);
