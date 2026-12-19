# TRX Supabase Migration Baseline

This document records the migration state observed during the read-only Phase 1 baseline audit. It is documentation only; it is **not** an executable migration and must not be applied to any database.

## Project baseline

- Supabase project: `appletheexchangetrx`
- Project ref: `axednjikcambzbkxyqpp`
- Region: `ap-southeast-1`
- Baseline observed: 2026-12-19
- Migration history source: remote Supabase migration history
- Runtime database/schema was not changed during this preparation.

## Important handling rules

1. Do not replay the migration history listed below against the existing project.
2. The remote migration history contained 49 entries at the baseline audit. At that time, the repository tracked only three SQL migration files. Subsequent Phase 2 work has added source-only migrations; the repository remains **not a complete reconstruction** of the database's migration history.
3. The three files present at the original Phase 1 baseline were:
   - `20261215013038_finalize_trx_orders_rpc_and_customer_phone.sql`
   - `20261215014500_bind_custom_jwt_customer_to_orders.sql`
   - `20261215015000_secure_trx_custom_jwt_signing_key.sql`
4. Earlier migrations and the WhatsApp session-table migrations are present in remote migration history but their corresponding SQL source files were not present in the checked repository migration directory at audit time.
5. Do not create synthetic historical SQL migrations from migration names alone. Recover original migration SQL from authoritative source control or a verified backup before attempting a full local history reconstruction.
6. New schema changes must be introduced as new, separately reviewed migrations. Source presence is not authorization to apply them to any database.

## Remote migration history observed

The following entries were returned by the Supabase migration history endpoint, in order:

| Version | Migration |
|---|---|
| 20261120134022 | create_master_prompt_table |
| 20261120175711 | create_mcp_image_storage |
| 20261120175743 | lock_down_mcp_image_metadata |
| 20261120202630 | create_products_table |
| 20261122064603 | remove_gtin_and_mpn_from_products |
| 20261122065221 | update_product_custom_labels |
| 20261122094252 | set_products_flash_sale_effective_date |
| 20261122112128 | flatten_products_duplicate_variants |
| 20261122231137 | create_users_table |
| 20261123004204 | implement_approved_eight_table_schema_and_random_variant_stock |
| 20261123025131 | allow_public_full_crud_on_customer_tables |
| 20261125005709 | create_trx_messages |
| 20261125010237 | extend_trx_messages_for_outbound |
| 20261125011633 | public_read_trx_messages |
| 20261125014039 | add_trx_push_infrastructure |
| 20261125014623 | expose_service_role_push_claim_rpc |
| 20261126113210 | add_interactive_message_metadata |
| 20261126113441 | schedule_trx_push_dispatch |
| 20261126115623 | remove_push_dispatch_vault_secret |
| 20261126115853 | provision_vapid_keys_in_vault |
| 20261130230739 | create_atrx_products |
| 20261201102903 | create_whatsapp_cloud_api_schema |
| 20261204064642 | allow_public_read_whatsapp_messages_realtime |
| 20261204081557 | enable_public_whatsapp_realtime_read |
| 20261206142756 | flatten_products_variants |
| 20261206142810 | finalize_products_flat_schema |
| 20261206165731 | whatsapp_status_monotonic_transition |
| 20261206165907 | whatsapp_inbound_conversation_monotonic |
| 20261207202914 | create_meta_catalog_backend |
| 20261207204943 | create_afdila_products_and_seed_iphone_variants |
| 20261209183709 | create_app_products_table |
| 20261210015741 | complete_app_products_meta_feed_fields |
| 20261210033501 | app_realtime_custom_oidc_role_rls_publication |
| 20261210033733 | optimize_app_livechat_rls_auth_claims |
| 20261210191849 | convert_app_products_id_to_uuid |
| 20261211222926 | change_app_products_additional_image_links_to_text |
| 20261213023056 | align_trx_products_with_meta_catalog_feed |
| 20261213023224 | create_trx_products_meta_feed |
| 20261213023332 | drop_trx_tables_except_trx_products |
| 20261213055232 | add_guest_sessions_to_trx_orders |
| 20261214142337 | drop_trx_tables_except_products |
| 20261214180206 | create_trx_store_tables |
| 20261215013038 | finalize_trx_orders_rpc_and_customer_phone |
| 20261215014452 | bind_custom_jwt_customer_to_orders |
| 20261215015048 | secure_trx_custom_jwt_signing_key |
| 20261215015746 | add_trx_order_whatsapp_flow_backend |
| 20261215065959 | add_whatsapp_registration_sessions |
| 20261215072511 | add_whatsapp_login_sessions |
| 20261217003534 | normalize_trx_products_item_group_id_format |

## Auth-related baseline

The following remote migrations are especially relevant to the upcoming authentication work:

- `20261215015048_secure_trx_custom_jwt_signing_key`
- `20261215065959_add_whatsapp_registration_sessions`
- `20261215072511_add_whatsapp_login_sessions`

The runtime audit also observed these existing database objects: `trx_customers`, `trx_whatsapp_login_sessions`, `trx_whatsapp_registration_sessions`, `trx_whatsapp_messages`, and `trx_get_jwt_secret`. The RPC `trx_confirm_whatsapp_registration` was not present at audit time.

## Phase 1 scope

This baseline records source provenance and migration-history drift only. It does not:

- execute SQL or apply migrations;
- alter tables, indexes, policies, functions, or data;
- claim that repository migration history is fully reproducible;
- approve the authentication remediation planned for Phase 2.


## Source-only migrations added after the baseline

These migration files were added to `audit/phase-2-backend-auth` after the read-only baseline. They are **not applied** to the Supabase project:

- `20261219160000_phase_2_whatsapp_auth_remediation.sql`
- `20261219170000_create_trx_whatsapp_outbox.sql`

Do not replay historical migrations to reconstruct the production schema. The Phase 2 and outbox migrations require separate review and isolated validation before any production approval.

## Source-only worker addition

Added after the outbox migration source:

- `supabase/functions/trx-whatsapp-outbox-worker/index.ts`
- Refactored `supabase/functions/trx-whatsapp-webhook/index.ts` to enqueue outbound messages.
- Added worker function configuration to `supabase/config.toml`.

The worker and webhook source require the outbox migration and runtime secrets. They have not been deployed or executed. No production database or project settings were changed.
