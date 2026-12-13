-- B13 (WS-246): before PostgreSQL 15, PUBLIC holds CREATE on schema public, which would let the runtime role (opanel_app, migration 0014) create objects there. The migrating role owns the schema and keeps its rights; on PostgreSQL 15 and later this changes nothing.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
