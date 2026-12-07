# Production Supabase migration ledger reconciliation

**Audit date:** 2026-11-21  
**Supabase project:** `xyvspvtdaacqfmfocvhw` (Bridgefort, eu-west-2)  
**Audited code base:** production merge `4b4c2024038ad236669944821eb51e0b843160ac`  
**Scope:** read-only production inspection plus source-control filename reconciliation. No production schema or migration-ledger writes were made for this audit.

## Executive result

The production ledger contains **322** migration records. The active migration directory contains **317** SQL migration files after historical source recovery, two forward-only repairs, and archival of seven unmatched local migration artifacts.

Nine local migration files were matched to existing production ledger versions after checking their SQL intent against the deployed schema state. Their filenames were aligned to the production versions in this branch; SQL bodies were preserved unchanged.

After the initial nine filename alignments and fourteen historical-source recoveries:

- **7** production ledger versions still have no exact local version file.
- **0** stale local-only migration versions remain in the active migration directory. The seven original artifacts are preserved under `docs/database/unmatched-local-migrations/` and are not candidates for automatic replay.
- Two production ledger records share the same migration name: `20261016020017` and `20261016020023`, both named `20261015215000_grant_manager_documentation_management`.

This branch does **not** claim the production migration history is fully reconciled. Seven production ledger versions still lack their exact historical SQL. Two new forward-only migrations are staged in the active directory and are expected to be pending until separately reviewed and applied.

## Verified filename/version alignments

The following local migration files were renamed to the version recorded in production. The SQL content was copied without modification; old filenames were removed from this branch.

| Previous local filename | Production ledger version/name |
|---|---|
| `20261007170000_leo_crm_conversation_links.sql` | `20261007161616_leo_crm_conversation_links` |
| `20261007173000_inspection_booking_service_journey_link.sql` | `20261007163039_inspection_booking_service_journey_link` |
| `20261007195500_leo_knowledge_source_monitor.sql` | `20261007185825_20261007195500_leo_knowledge_source_monitor` |
| `20261007195600_leo_knowledge_source_monitor_cron.sql` | `20261007185839_20261007195600_leo_knowledge_source_monitor_auth` |
| `20261007196500_lock_leo_version_snapshot_function.sql` | `20261007190217_20261007196500_lock_leo_version_snapshot_function` |
| `20261106193000_allow_inactive_bhrealtor_referral_attribution.sql` | `20261108214507_allow_inactive_bhrealtor_referral_attribution` |
| `20261108220000_enable_hero_slides_realtime.sql` | `20261108214842_enable_hero_slides_realtime` |
| `20261108221500_travel_enquiry_security_and_permissions.sql` | `20261108215242_travel_enquiry_security_and_permissions` |
| `20261113131000_create_private_career_resumes_bucket.sql` | `20261113121122_create_private_career_resumes_bucket` |

Read-only production evidence checked for these mappings included:

- Leo conversation and inspection-booking linkage columns and indexes exist; the inspection CRM trigger/function is installed.
- Leo source-sync table/index and the scheduled source-monitor job exist.
- Leo version-snapshot function is not executable by `anon` or `authenticated`, and is executable by `service_role`.
- BH-Realtor referral lookup/sponsor functions are installed with anonymous lookup execution denied.
- `hero_slides` is in the Supabase Realtime publication.
- Travel enquiry rate limiting exists; anonymous INSERT/SELECT/UPDATE/DELETE privileges on `travel_bookings` are false and the old permissive public insert policy is absent.
- The `resumes` bucket is private and the two expected upload/reviewer policies exist.

These checks establish that the corresponding features are present in production. They do not reconstruct the exact historical SQL text that originally created every object.

## Remaining production ledger versions without exact local files

The following **7** versions remain unmatched:

- `20261007164836 leo_knowledge_base_rag`
- `20261007164939 leo_knowledge_source_unique`
- `20261007164959 leo_knowledge_source_constraint`
- `20261007165248 leo_public_chat_and_kb_roles`
- `20261007165714 leo_kb_search_or_terms`
- `20261027041852 production_repair_hr_admin_it_workspace_20261027`
- `20261027041927 tighten_hr_workspace_table_grants_20261027`

Read-only state checks show several corresponding objects/features currently exist: Leo knowledge tables and source constraints, BH-Realtor promotions, rich email campaign columns, admin menu visibility/audit tables, downline/network functions, HR workspace tables, and the welcome-email trigger's execute permission is denied to both `anon` and `authenticated`. The exact SQL provenance for these 7 records is not present in the current migration directory and has not been reconstructed from database state.

Fourteen migration files have now been restored from historical Git source and aligned to production ledger versions. This includes the five recovered from original commit diffs: `20261010100741_manager_admin_menu_visibility_controls.sql` (commit `88daa0594920c4cc0e789893aeaaaf5ba2f8c31c`), `20261010101105_admin_menu_visibility_audit_trail.sql` (commit `9efdb6cf87229da27e2753c0ad563af60ca1dd21`), `20261010181827_enable_manager_admin_workspace_permissions.sql` (commit `86254270957551a5cc3e80fbd15d83e20958146e`), `20261010223058_bound_bhrealtor_network_tree_results.sql` (commit `7accfdfca1d75b7bb71ab8124bb83eb9f0970b37`), and `20261011152023_bound_downline_ids_recursion.sql` (commit `799211b9faeed6e1fb8b7315db2668d222f2acaf`).

Six further exact scripts were recovered from historical repository trees and matched to their production versions: Leo knowledge reconciliation (`20261008043732`, source file from commit `9efdb6cf87229da27e2753c0ad563af60ca1dd21`); BH-Realtor promotions (`20261008045426`); public promo seed (`20261008115443`); email campaign rich content/attachments (`20261008135304`); admin menu visibility base table (`20261009095237`); and welcome-email trigger execute hardening (`20261010222819`, source commit `7accfdfca1d75b7bb71ab8124bb83eb9f0970b37`). Their SQL was copied from the historical files and checked against current production objects/data/privileges.

The promo emoji cleanup migration (`20261011152647`) was recovered from historical commit `36c74298c213b516a7370ed853ce3509f1735c20`. The two duplicate manager-documentation ledger records (`20261016020017` and `20261016020023`) were both restored from the same original migration file in commit `e698034834787b49b6f6e044c4746f225b75282b`; the recovered SQL is an idempotent permission-row update. Neither copy has been replayed against production.

The two manager-documentation entries are duplicate-name ledger records. Their original SQL source is now recovered from the historical PR #48 commit and copied under both production ledger versions. Preserve both records; do not delete either entry.

## Local-only migration disposition and forward repairs

The seven original local-only migration files were preserved verbatim under `docs/database/unmatched-local-migrations/` and removed from the active migration directory so a future migration push cannot blindly replay them:

| Archived artifact | Evidence and disposition |
|---|---|
| `20261007193000_leo_knowledge_role_filtered_search.sql` | The live `search_leo_knowledge_v2` definition matches the role/audience/review/expiry search behavior and is executable only by `service_role`. Exact original ledger provenance remains unproven; archived. |
| `20261007194500_leo_knowledge_version_history.sql` | Live version table and snapshot/increment triggers exist; snapshot execution is restricted to `service_role`. Exact applied version remains unproven; archived. |
| `20261015215000_grant_manager_documentation_management.sql` | Original local-only filename archived; exact historical SQL was recovered and restored under both production ledger versions `20261016020017` and `20261016020023`. |
| `20261019160000_crm_admin_hr_it_workspace.sql` | HR tables, RLS policies, and trigger functions exist; subsequent October 27 repair/tightening and November 2 access migrations are recorded. Archived to prevent replay over later policy changes. |
| `20261020120000_guard_admin_tab_permission_changes.sql` | Guard function/trigger absent. Original retained in archive; replaced in active migrations by forward-only `20261121150000_guard_admin_tab_permission_changes_forward.sql`. |
| `20261106190100_harden_supabase_admin_default_privileges.sql` | Not applied; current migration executor is `postgres` and is not a member of `supabase_admin`. Archived until an appropriately authorized executor can perform a reviewed privilege change. |
| `20261108215900_enable_auth_and_mlm_realtime.sql` | Production already publishes `mlm_packages`; `auth_carousel_slides` is RLS-enabled with a public active-row SELECT policy but is not published. Original retained in archive; forward-only `20261121150100_enable_auth_carousel_realtime_forward.sql` stages only the missing publication. |

The HR tables currently grant authenticated CRUD privileges, but their RLS policies restrict row access and no anonymous grants were found. The manager policies use `FOR ALL`, so broad revocation was not applied without role-specific regression testing. No blanket HR grant revocation was added because the manager policies intentionally support HR administration and a safe role-by-role behavior test is still required.

The two forward migrations are source-control changes only. They have **not** been applied to production. Their versions are newer than the current production ledger maximum and avoid reusing the old timestamps.

## Production security observations

The audit confirmed:

- `travel_bookings` has no direct anonymous CRUD privileges and no old public INSERT policy.
- `consume_travel_enquiry_rate_limit` is a security-definer function; the rate-limit table is protected by RLS and restricted grants.
- `handle_new_user()` cannot be executed by `anon` or `authenticated`.
- HR tables have RLS enabled and no anonymous SELECT/INSERT table grants.
- The HR manager predicate and policies are present.
- The manager `admin:manage_travels` and `admin:manage_documentation` permission rows are present.
- The BMC migration versions remain present in the production ledger and their tables/triggers/RLS remain installed.

## Safe completion plan

1. Recover the exact original SQL for the 7 unmatched production records from trusted historical source control, deployment artifacts, or an authorized database migration archive.
2. Compare recovered SQL to the live schema and migration ledger; preserve duplicate records and original ordering.
3. Continue source recovery for the seven remaining production-only ledger records. Preserve archived local artifacts and leave the `supabase_admin` default-privilege change blocked until an authorized executor is available.
4. For genuinely unapplied changes, review and create a new forward-only migration with a fresh version; never reuse an old timestamp. Two such forward repairs are staged for the absent admin-tab guard and missing auth-carousel Realtime publication.
5. Validate the complete local migration directory against production in a disposable PostgreSQL environment.
6. Recheck Supabase Preview after source recovery. Do not use no-op placeholder files, delete migration-ledger rows, run old migrations again, or apply a blanket `migration repair` merely to silence the warning.

**No production migrations were executed, no production ledger rows were changed, and no client/CRM/referral data was modified during this reconciliation work.**


---

## Supplemental read-only refresh — 2026-12-03

The original sections above preserve the 2026-11-21 audit snapshot. A fresh read-only comparison was completed on 2026-12-03 against the live Supabase migration ledger and the current `main` migration directory.

### Current production ledger and source-control alignment

- Live production ledger: **326** migration records.
- Current `main` migration directory: **313** SQL files before this reconciliation is merged.
- This PR's reconciliation branch contains **317** active SQL files, including the recovered historical sources, the archived unmatched local artifacts, and two forward-only repairs.
- Combining this PR with current `main` is expected to produce **322** active migration files. The four BMC migrations added after the original 2026-11-21 audit are retained from current `main`; the commission-engine filename `20261121171609_bmc_division_commission_engine.sql` already matches production.
- Three further applied BMC migrations had local filenames that did not match their production versions. They are being aligned without SQL edits in [PR #152](https://github.com/pnet45/bridgefort-estate-gateway-94/pull/152):
  - `20261125180000_central_bmc_identity_kyc.sql` → `20261125105916_central_bmc_identity_kyc.sql`
  - `20261125190000_unified_bmc_referral_and_commission_holds.sql` → `20261125105922_unified_bmc_referral_and_commission_holds.sql`
  - `20261125200000_bmc_homes_direct_commissions.sql` → `20261125105928_bmc_homes_direct_commissions.sql`
- Each PR #152 target file was checked byte-for-byte against its previous local file. The live ledger contains the three target versions, and read-only catalog checks confirmed the related BMC tables, RLS, functions and triggers exist.
- PR #133 is closed as redundant because its exact commission-engine filename and workflow references are already present on current `main`, and production records version `20261121171609`.

### Expected inventory after #130 and #152 are merged

The remaining **7 production ledger versions without exact local SQL** are still:

- `20261007164836` — `leo_knowledge_base_rag`
- `20261007164939` — `leo_knowledge_source_unique`
- `20261007164959` — `leo_knowledge_source_constraint`
- `20261007165248` — `leo_public_chat_and_kb_roles`
- `20261007165714` — `leo_kb_search_or_terms`
- `20261027041852` — `production_repair_hr_admin_it_workspace_20261027`
- `20261027041927` — `tighten_hr_workspace_table_grants_20261027`

Three local migrations are intentionally pending and are **not** represented in the production ledger:

- `20261121150000_guard_admin_tab_permission_changes_forward.sql`
- `20261121150100_enable_auth_carousel_realtime_forward.sql`
- `20261123123000_bmc_campaign_house_commission_rates.sql`

These pending migrations must receive their own review and explicit release authorization before any migration push. The BMC referral/profile migrations currently under review in PRs #142, #150 and #151 are not part of the production ledger inventory because they have not been merged or applied.

**This refresh was read-only. No production migrations were executed, no production ledger rows were changed, and no production deployment was performed.**


---

## Current-main read-only refresh — 2026-12-04

This section supersedes the 2026-12-03 inventory above. The audit was rerun against the live production migration ledger and the current `main` branch after BMC consolidation PR #160 and BMC migration filename alignment PR #161.

### Verified inventory before this reconciliation

- Production migration ledger: **326** records.
- Current `main` active SQL migration files: **318**.
- Production ledger versions without a matching active local filename: **30**.
- Local migration filenames whose version is not in the production ledger: **22**.

### Source recovery and filename alignment in this PR

- **23** migration files have been restored/aligned to versions already present in the production ledger.
- **9** existing local files are renamed to their exact production ledger versions; all nine new/old file pairs were verified byte-for-byte identical by Git blob SHA.
- **14** additional historical migration files were restored from the reviewed historical source branch; each filename version is present in the live production ledger.
- **7** unmatched local-only SQL artifacts are preserved under `docs/database/unmatched-local-migrations/` and removed from the active migration directory to prevent accidental replay.
- No new SQL migration version is introduced by this reconciliation. No production SQL or migration ledger changes are performed.

### Expected inventory after this PR

- Active local migration files: **325**.
- Production ledger versions still missing exact local SQL: **7**.
- Local-only active migrations pending separate review: **6**.

The seven remaining production versions without exact local SQL are:

- `20261007164836` — `leo_knowledge_base_rag`
- `20261007164939` — `leo_knowledge_source_unique`
- `20261007164959` — `leo_knowledge_source_constraint`
- `20261007165248` — `leo_public_chat_and_kb_roles`
- `20261007165714` — `leo_kb_search_or_terms`
- `20261027041852` — `production_repair_hr_admin_it_workspace_20261027`
- `20261027041927` — `tighten_hr_workspace_table_grants_20261027`

The six local-only active migrations are intentionally left pending and must not be pushed without separate review and explicit release authorization:

- `20261123123000_bmc_campaign_house_commission_rates.sql`
- `20261125193000_bmc_client_profile_referral_attribution.sql`
- `20261127133000_bmc_signup_referral_order_attribution.sql`
- `20261127150000_profile_spouse_and_joint_purchase_details.sql`
- `20261203114000_bmc_homes_installment_commission_guard.sql`
- `20261203150000_bmc_network_tree.sql`

The two forward-only repairs present only in the older draft PR #130 (`20261121150000` and `20261121150100`) are deliberately excluded from this reconciliation because they are not recorded in the production ledger and have not received separate release authorization.

### Release safety

This PR is source-control reconciliation only. Do not run `supabase db push`, replay historical migrations, use `migration repair`, alter production ledger rows, or deploy production as part of this work. The seven unrecovered production versions remain an explicit blocker for declaring the full migration history reconciled.

---

## Authoritative source recovery refresh — 2026-12-07

The seven remaining historical migration sources were recovered directly from the production Supabase migration ledger's `supabase_migrations.schema_migrations.statements` array. This is the original SQL stored with each applied migration, not SQL reconstructed from the current schema.

Each restored file was fetched back from this branch and compared byte-for-byte with the corresponding production `statements[1]` value. All seven comparisons matched exactly.

| Production version | Restored source file | Original SQL size |
|---|---|---:|
| `20261007164836` | `20261007164836_leo_knowledge_base_rag.sql` | 3,096 characters |
| `20261007164939` | `20261007164939_leo_knowledge_source_unique.sql` | 140 characters |
| `20261007164959` | `20261007164959_leo_knowledge_source_constraint.sql` | 109 characters |
| `20261007165248` | `20261007165248_leo_public_chat_and_kb_roles.sql` | 2,657 characters |
| `20261007165714` | `20261007165714_leo_kb_search_or_terms.sql` | 1,475 characters |
| `20261027041852` | `20261027041852_production_repair_hr_admin_it_workspace_20261027.sql` | 9,941 characters |
| `20261027041927` | `20261027041927_tighten_hr_workspace_table_grants_20261027.sql` | 449 characters |

### Reconciled source inventory

- Production migration ledger: **326** records.
- Active local migration files after restoring the seven sources: **332**.
- Production ledger versions without an exact local source file: **0**.
- Local-only active migrations pending separate review: **6**.
- The six pending migrations remain unchanged and are not approved for production application by this source-recovery PR.

The seven files are historical source restoration only. Their SQL bodies were copied exactly from the production migration ledger. No migration was replayed; no production schema, data, migration ledger, settings, or deployment was changed.

The pending `20261123123000_bmc_campaign_house_commission_rates.sql` remains a separate business-impact review because it replaces the legacy BH-Realtors property-sale commission function and changes future commission calculations. Restoring the seven historical sources does not approve that change or alter existing BH-Realtors referral, sale, commission, wallet, or withdrawal history.
