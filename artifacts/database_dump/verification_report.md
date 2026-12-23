# ST-07 restoration verification report

## Environment and inputs

- Target schema: `artifacts/schema.sql` (approved Global SaaS target).
- Fixtures: `artifacts/seed_dummy_data.sql` (synthetic only).
- PostgreSQL server: 13.23.
- `pg_dump`, `pg_restore`, and `psql`: 13.23; the PostgreSQL 13.23 `psql`
  client was used to restore both SQL files.
- No production/shared data or usable credentials were used. All seven seeded
  user password fields contain the non-login sentinel `!disabled!`.

## Restore outcomes

| Restore path | Result |
| --- | --- |
| Full custom archive into a fresh PostgreSQL 13.23 database | Passed |
| Schema-only dump followed by synthetic fixture SQL into a fresh database | Passed |
| Schema-only dump followed by the data-only custom archive into a fresh database | Passed; restored with `--disable-triggers`, then checked relationships |

Both custom archives contain data entries for all 34 tables. The full archive
restored without disabling triggers.

## Restored schema checks

| Object/check | Result |
| --- | ---: |
| Base tables | 34 |
| Enum types | 21 |
| Indexes | 87 |
| Constraints | 120 |
| User-defined triggers | 1 |
| Foreign keys not validated | 0 |

## Fixture table counts

The following exact counts were checked after full-archive restoration and
matched the schema-plus-fixture-SQL and schema-plus-data-archive restores:

| Table | Rows | Table | Rows |
| --- | ---: | --- | ---: |
| `candidate` | 7 | `candidate_files` | 14 |
| `candidate_onboarding` | 2 | `candidate_test_assignment` | 7 |
| `coding_language_support` | 8 | `coding_problem` | 3 |
| `coding_submission` | 5 | `coding_test_case` | 7 |
| `departments` | 3 | `employee` | 7 |
| `invitation_audit_log` | 6 | `judge_job` | 5 |
| `language` | 5 | `otp_challenges` | 3 |
| `permissions` | 8 | `platform_audit_log` | 3 |
| `proctoring_event` | 3 | `programmes` | 4 |
| `project_categories` | 7 | `projects` | 5 |
| `question_assigned_to_candidate` | 18 | `question_bank` | 12 |
| `question_categories` | 6 | `role_permissions` | 22 |
| `roles` | 7 | `subscription_plans` | 4 |
| `tenant_memberships` | 6 | `tenant_subscriptions` | 2 |
| `tenants` | 2 | `test_assigned_to_candidate` | 6 |
| `test_case_execution` | 11 | `test_violation` | 3 |
| `user_role_assignments` | 6 | `users` | 7 |

## Relationship and safety checks

- No candidate-file tenant differs from its candidate's tenant.
- Every coding problem references a question of type `CODING`.
- No orphan question assignments or coding submissions were found.
- Full restore retained validated foreign-key constraints.
- All seeded password fields use `!disabled!`; the previously documented
  shared test password and its hash were removed from the fixture source.
- File object keys and OTP/invitation/Judge0 values are synthetic placeholders;
  no external media or live provider credentials are included.

## Result

ST-07 acceptance checks passed on PostgreSQL 13.23. The schema-only SQL,
synthetic fixture SQL, data-only custom archive, full custom archive, restore
instructions, and this report are available under `artifacts/`.
