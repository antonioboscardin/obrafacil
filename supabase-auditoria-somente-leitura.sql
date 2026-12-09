-- Auditoria somente leitura: políticas, RLS, privilégios, triggers,
-- funções SECURITY DEFINER e buckets no estado atual do banco.

SELECT
  n.nspname AS schema_name,
  c.relname AS relation_name,
  c.relkind AS relation_kind,
  c.relrowsecurity AS row_level_security_enabled,
  c.relforcerowsecurity AS row_level_security_forced
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname IN ('public', 'storage')
  AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
ORDER BY n.nspname, c.relname;

SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual AS using_expression,
  with_check AS with_check_expression
FROM pg_catalog.pg_policies
WHERE schemaname IN ('public', 'storage')
ORDER BY schemaname, tablename, policyname;

SELECT
  n.nspname AS schema_name,
  c.relname AS relation_name,
  role_set.role_name,
  pg_catalog.has_table_privilege(role_set.role_name, c.oid, 'SELECT') AS can_select,
  pg_catalog.has_table_privilege(role_set.role_name, c.oid, 'INSERT') AS can_insert,
  pg_catalog.has_table_privilege(role_set.role_name, c.oid, 'UPDATE') AS can_update,
  pg_catalog.has_table_privilege(role_set.role_name, c.oid, 'DELETE') AS can_delete,
  pg_catalog.has_table_privilege(role_set.role_name, c.oid, 'TRUNCATE') AS can_truncate,
  pg_catalog.has_table_privilege(role_set.role_name, c.oid, 'REFERENCES') AS can_reference,
  pg_catalog.has_table_privilege(role_set.role_name, c.oid, 'TRIGGER') AS can_trigger
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
CROSS JOIN (VALUES ('anon'::TEXT), ('authenticated'::TEXT)) AS role_set(role_name)
WHERE n.nspname IN ('public', 'storage')
  AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
ORDER BY n.nspname, c.relname, role_set.role_name;

SELECT
  n.nspname AS schema_name,
  c.relname AS relation_name,
  CASE
    WHEN grant_item.grantee = 0 THEN 'PUBLIC'
    ELSE grantee.rolname
  END AS grantee,
  grant_item.privilege_type,
  grant_item.is_grantable
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
CROSS JOIN LATERAL pg_catalog.aclexplode(
  COALESCE(c.relacl, pg_catalog.acldefault('r', c.relowner))
) AS grant_item
LEFT JOIN pg_catalog.pg_roles grantee ON grantee.oid = grant_item.grantee
WHERE n.nspname IN ('public', 'storage')
  AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
  AND (grant_item.grantee = 0 OR grantee.rolname IN ('anon', 'authenticated'))
ORDER BY n.nspname, c.relname, grantee, grant_item.privilege_type;

SELECT
  n.nspname AS schema_name,
  c.relname AS relation_name,
  a.attname AS column_name,
  role_set.role_name,
  pg_catalog.has_column_privilege(role_set.role_name, c.oid, a.attnum, 'SELECT') AS can_select,
  pg_catalog.has_column_privilege(role_set.role_name, c.oid, a.attnum, 'INSERT') AS can_insert,
  pg_catalog.has_column_privilege(role_set.role_name, c.oid, a.attnum, 'UPDATE') AS can_update,
  pg_catalog.has_column_privilege(role_set.role_name, c.oid, a.attnum, 'REFERENCES') AS can_reference
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid
CROSS JOIN (VALUES ('anon'::TEXT), ('authenticated'::TEXT)) AS role_set(role_name)
WHERE n.nspname IN ('public', 'storage')
  AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
  AND a.attnum > 0
  AND NOT a.attisdropped
ORDER BY n.nspname, c.relname, a.attnum, role_set.role_name;

SELECT
  trigger_schema.nspname AS schema_name,
  relation.relname AS relation_name,
  trigger_row.tgname AS trigger_name,
  trigger_row.tgenabled AS enabled_state,
  pg_catalog.pg_get_triggerdef(trigger_row.oid, TRUE) AS trigger_definition,
  function_schema.nspname AS function_schema,
  procedure.proname AS function_name,
  pg_catalog.pg_get_function_identity_arguments(procedure.oid) AS function_arguments
FROM pg_catalog.pg_trigger trigger_row
JOIN pg_catalog.pg_class relation ON relation.oid = trigger_row.tgrelid
JOIN pg_catalog.pg_namespace trigger_schema ON trigger_schema.oid = relation.relnamespace
JOIN pg_catalog.pg_proc procedure ON procedure.oid = trigger_row.tgfoid
JOIN pg_catalog.pg_namespace function_schema ON function_schema.oid = procedure.pronamespace
WHERE NOT trigger_row.tgisinternal
  AND trigger_schema.nspname IN ('public', 'storage')
ORDER BY trigger_schema.nspname, relation.relname, trigger_row.tgname;

SELECT
  function_schema.nspname AS schema_name,
  procedure.proname AS function_name,
  pg_catalog.pg_get_function_identity_arguments(procedure.oid) AS identity_arguments,
  pg_catalog.pg_get_function_result(procedure.oid) AS result_type,
  procedure.proconfig AS function_settings_including_search_path,
  procedure.proacl AS raw_function_acl,
  CASE
    WHEN acl_item.grantee = 0 THEN 'PUBLIC'
    ELSE pg_catalog.pg_get_userbyid(acl_item.grantee)
  END AS acl_grantee,
  acl_item.privilege_type AS acl_privilege,
  acl_item.is_grantable AS acl_grantable,
  pg_catalog.pg_get_userbyid(acl_item.grantor) AS acl_grantor,
  pg_catalog.pg_get_functiondef(procedure.oid) AS function_definition
FROM pg_catalog.pg_proc procedure
JOIN pg_catalog.pg_namespace function_schema ON function_schema.oid = procedure.pronamespace
CROSS JOIN LATERAL pg_catalog.aclexplode(
  COALESCE(procedure.proacl, pg_catalog.acldefault('f', procedure.proowner))
) AS acl_item
WHERE procedure.prosecdef
  AND function_schema.nspname IN ('public', 'storage')
ORDER BY function_schema.nspname, procedure.proname, identity_arguments, acl_grantee;

SELECT
  id,
  name,
  public AS bucket_is_public,
  file_size_limit,
  allowed_mime_types
FROM storage.buckets
ORDER BY id;
