-- Grant backend service_role privileges on CRM tables
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE
    ON TABLE customers, leads, customer_interactions, follow_ups
    TO service_role;
