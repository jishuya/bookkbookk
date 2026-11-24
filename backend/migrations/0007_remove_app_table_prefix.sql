ALTER TABLE app_users RENAME TO users;
ALTER TABLE app_sessions RENAME TO sessions;
ALTER TABLE app_push_subscriptions RENAME TO push_subscriptions;
ALTER TABLE IF EXISTS app_migrations RENAME TO schema_migrations;
