# Global SaaS database dump and restore

These artifacts use `artifacts/schema.sql` as the approved Global SaaS target
schema. They do not represent the current legacy backend runtime schema.
PostgreSQL 13.23 was used to generate and verify the dumps; the schema source
declares PostgreSQL 13+ compatibility.

## Artifacts

- `schema.sql`: PostgreSQL schema-only dump, including tables, enum types,
  indexes, constraints, functions, and triggers.
- `../seed_dummy_data.sql`: dependency-ordered, synthetic fixture data in
  plain SQL. The user `password_hash` values are the non-login sentinel
  `!disabled!`; these accounts must not be used to sign in.
- `target_saas_dev_data.pgdump`: custom-format data-only archive.
- `target_saas_dev.pgdump`: complete custom-format schema and data archive.
- `verification_report.md`: PostgreSQL version, restore results, object counts,
  fixture counts, and relationship checks.

No production/shared database data or usable credentials are included. Keep
database connection settings outside these files and commands. Configure
libpq variables such as `PGHOST`, `PGPORT`, `PGUSER`, and `PGPASSFILE`, or use
interactive password prompts. Never put passwords in command arguments.

## Build a disposable development database

Use an empty database. `artifacts/schema.sql` and the fixture seed are the
authoritative inputs; do not use a production or unverified database as the
dump source.

```sh
DB=assignmentportal_st07_source
createdb "$DB"
psql -X -v ON_ERROR_STOP=1 --dbname="$DB" --file=artifacts/schema.sql
psql -X -v ON_ERROR_STOP=1 --dbname="$DB" --file=artifacts/seed_dummy_data.sql
```

The fixture file uses fixed synthetic IDs so foreign-key relationships and
restoration counts remain repeatable.

## Generate the dumps

Use PostgreSQL 13.23 or newer client tools. For the checked-in artifacts, the
server, `pg_dump`, `pg_restore`, and `psql` were version 13.23. The schema
source specifies PostgreSQL 13+; this artifact set was validated on 13.23.

```sh
DB=assignmentportal_st07_source
pg_dump --schema-only --no-owner --no-acl \
  --dbname="$DB" --file=artifacts/database_dump/schema.sql
pg_dump --format=custom --data-only --no-owner --no-acl \
  --dbname="$DB" --file=artifacts/database_dump/target_saas_dev_data.pgdump
pg_dump --format=custom --no-owner --no-acl \
  --dbname="$DB" --file=artifacts/database_dump/target_saas_dev.pgdump
```

The checked-in `artifacts/seed_dummy_data.sql` is the plain-SQL data fixture
load. A generic plain-text `pg_dump --data-only` output is not provided: the
schema has a coding-problem validation trigger whose dependency is not
represented by a foreign key, so ordinary table ordering can fail during
plain-SQL data restore. The custom data-only archive can be restored with
triggers disabled as described below; this requires a superuser and should
only be used with this trusted synthetic fixture.

## Restore into a fresh database

### Recommended: restore the complete custom archive

Create a new, empty database and restore the complete archive. Do not restore
over an existing database.

```sh
RESTORE_DB=assignmentportal_st07_restored
createdb "$RESTORE_DB"
pg_restore --exit-on-error --no-owner --no-acl \
  --dbname="$RESTORE_DB" artifacts/database_dump/target_saas_dev.pgdump
```

### Restore schema and plain-SQL fixture separately

```sh
RESTORE_DB=assignmentportal_st07_sql_restored
createdb "$RESTORE_DB"
psql -X -v ON_ERROR_STOP=1 --dbname="$RESTORE_DB" \
  --file=artifacts/database_dump/schema.sql
psql -X -v ON_ERROR_STOP=1 --dbname="$RESTORE_DB" \
  --file=artifacts/seed_dummy_data.sql
```

### Restore the data-only custom archive

Create an empty database and apply the schema-only dump first:

```sh
RESTORE_DB=assignmentportal_st07_data_restored
createdb "$RESTORE_DB"
psql -X -v ON_ERROR_STOP=1 --dbname="$RESTORE_DB" \
  --file=artifacts/database_dump/schema.sql
pg_restore --data-only --disable-triggers --exit-on-error --no-owner --no-acl \
  --dbname="$RESTORE_DB" artifacts/database_dump/target_saas_dev_data.pgdump
```

`--disable-triggers` is needed for the custom trigger and cyclic employee
relationships. It requires superuser privileges and temporarily bypasses
foreign-key triggers during loading. Run the relationship checks in the
verification report after this selective restore. Prefer the complete archive
or schema plus the ordered fixture SQL for routine restoration.

Use `pg_restore --list artifacts/database_dump/target_saas_dev.pgdump` to
inspect a custom archive without restoring it.
