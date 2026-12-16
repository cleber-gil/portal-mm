import { neon } from "@neondatabase/serverless";

let _sql = null;
export function sql() {
  if (!_sql) {
    const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!url) throw new Error("Banco não configurado (DATABASE_URL ausente).");
    _sql = neon(url);
  }
  return _sql;
}

let schemaReady = null;
// cria as tabelas na primeira chamada (idempotente)
export function ensureSchema() {
  if (!schemaReady) {
    schemaReady = (async () => {
      const db = sql();
      await db`CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_login_at TIMESTAMPTZ
      )`;
      await db`CREATE TABLE IF NOT EXISTS user_modules (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        module_id TEXT NOT NULL,
        level TEXT NOT NULL DEFAULT 'edit',
        PRIMARY KEY (user_id, module_id)
      )`;
      // permissões detalhadas por módulo; a coluna level fica só por compatibilidade
      // (view -> Leitura; edit -> as quatro, preenchido uma única vez)
      await db`ALTER TABLE user_modules ADD COLUMN IF NOT EXISTS can_read BOOLEAN`;
      await db`ALTER TABLE user_modules ADD COLUMN IF NOT EXISTS can_create BOOLEAN`;
      await db`ALTER TABLE user_modules ADD COLUMN IF NOT EXISTS can_edit BOOLEAN`;
      await db`ALTER TABLE user_modules ADD COLUMN IF NOT EXISTS can_delete BOOLEAN`;
      await db`UPDATE user_modules SET can_read = TRUE, can_create = (level = 'edit'),
        can_edit = (level = 'edit'), can_delete = (level = 'edit') WHERE can_read IS NULL`;
      // senha temporária: obriga a trocar no próximo acesso
      await db`ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE`;
      await db`ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ`;
      // hierarquia: perfil, gestor responsável e filiais
      await db`ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'usuario'`;
      await db`ALTER TABLE users ADD COLUMN IF NOT EXISTS manager_id INTEGER REFERENCES users(id) ON DELETE SET NULL`;
      await db`ALTER TABLE users ADD COLUMN IF NOT EXISTS all_branches BOOLEAN NOT NULL DEFAULT FALSE`;
      // CPF da vendedora no CRM (define a carteira dela lá)
      await db`ALTER TABLE users ADD COLUMN IF NOT EXISTS crm_cpf TEXT`;
      await db`CREATE TABLE IF NOT EXISTS user_branches (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        branch_code INTEGER NOT NULL,
        PRIMARY KEY (user_id, branch_code)
      )`;
      await db`CREATE TABLE IF NOT EXISTS audit_log (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        module_id TEXT NOT NULL,
        action TEXT NOT NULL,
        payload JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`;
      // histórico de classificação por referência (de → para), base do rastreio e do desfazer
      await db`CREATE TABLE IF NOT EXISTS classification_changes (
        id SERIAL PRIMARY KEY,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        user_name TEXT,
        source TEXT NOT NULL,
        reference_id INTEGER NOT NULL,
        reference_code TEXT NOT NULL,
        collection_code TEXT,
        type_code INTEGER NOT NULL,
        from_code TEXT,
        from_name TEXT,
        from_mixed BOOLEAN NOT NULL DEFAULT FALSE,
        to_code TEXT,
        to_name TEXT,
        ok BOOLEAN NOT NULL DEFAULT TRUE,
        error TEXT,
        undo_of INTEGER REFERENCES classification_changes(id) ON DELETE SET NULL,
        undone_by INTEGER REFERENCES classification_changes(id) ON DELETE SET NULL
      )`;
      await db`CREATE INDEX IF NOT EXISTS classification_changes_ref_idx ON classification_changes (reference_code)`;
      await db`CREATE INDEX IF NOT EXISTS classification_changes_date_idx ON classification_changes (created_at DESC)`;
      // segurança: versão da sessão (derruba logins antigos) e tentativas de login (anti força bruta)
      await db`ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0`;
      await db`CREATE TABLE IF NOT EXISTS login_attempts (
        id BIGSERIAL PRIMARY KEY,
        login TEXT NOT NULL,
        ip TEXT,
        ok BOOLEAN NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`;
      await db`CREATE INDEX IF NOT EXISTS login_attempts_login_idx ON login_attempts (login, created_at DESC)`;
      await db`CREATE INDEX IF NOT EXISTS login_attempts_ip_idx ON login_attempts (ip, created_at DESC)`;
      // "Esqueci minha senha": pedido que vai para o admin/gestor gerar a senha temporária
      await db`CREATE TABLE IF NOT EXISTS password_reset_requests (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        ip TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        resolved_at TIMESTAMPTZ,
        resolved_by INTEGER REFERENCES users(id) ON DELETE SET NULL
      )`;
      // senhas anteriores (só o hash): impede voltar a uma senha recente
      await db`CREATE TABLE IF NOT EXISTS password_history (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`;
      await db`CREATE INDEX IF NOT EXISTS password_history_user_idx ON password_history (user_id, created_at DESC)`;
      await db`CREATE INDEX IF NOT EXISTS password_reset_open_idx ON password_reset_requests (user_id) WHERE resolved_at IS NULL`;
    })().catch((e) => {
      schemaReady = null;
      throw e;
    });
  }
  return schemaReady;
}

export async function audit(userId, moduleId, action, payload) {
  try {
    await ensureSchema();
    await sql()`INSERT INTO audit_log (user_id, module_id, action, payload)
      VALUES (${userId}, ${moduleId}, ${action}, ${JSON.stringify(payload ?? null)})`;
  } catch {
    // log de auditoria nunca derruba a operação principal
  }
}
