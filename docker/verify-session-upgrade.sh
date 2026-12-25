#!/bin/sh
# Run from the Debian host. The live database is read only during rehearsal.
set -eu
umask 077
cd "$(dirname "$0")"
dir=${VV_BACKUP_DIR:-"$HOME/vaivarrer-backups"}
mkdir -p "$dir"
id="$(date -u +%Y%m%d%H%M%S)_$$"
check="vv_check_$id"
file="$dir/pre_sessions_$id.dump"
pg() {
  docker compose exec -T postgres sh -ec 'cmd=$1; shift; exec "$cmd" -U "$POSTGRES_USER" "$@"' postgres "$@"
}
pg pg_dump -Fc -d vaivarrer > "$file.partial"
mv "$file.partial" "$file"
printf 'Backup em %s\n' "$file"
pg createdb "$check"
trap 'pg dropdb "$check"' EXIT
pg pg_restore --exit-on-error --no-owner --no-acl -d "$check" < "$file"
for sql in dashboard diagnostics session_summaries; do
  pg psql -X -v ON_ERROR_STOP=1 -d "$check" < "$sql.sql"
done
pg psql -X -v ON_ERROR_STOP=1 -d "$check" <<'SQL'
SELECT count(*) AS sessoes, count(*) FILTER(WHERE fim_em <= now()-interval '720 hours') AS elegiveis FROM sessoes;
SELECT pg_size_pretty(pg_total_relation_size('session_events')) AS tamanho_dos_eventos;
EXPLAIN (ANALYZE,BUFFERS) SELECT * FROM vv_sessions ORDER BY inicio_em DESC,id LIMIT 50;
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM sessoes WHERE summary IS NOT NULL AND details_expired_at IS NULL
            AND summary IS DISTINCT FROM vv_snapshot(id)) THEN
  RAISE EXCEPTION 'Divergência entre o resumo e os eventos';
 END IF;
END $$;
SQL
printf 'Restauro e migrações verificados numa base temporária.\n'
