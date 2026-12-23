class DbMigration {
  final int version;
  final String name;
  final List<String> statements;

  const DbMigration({
    required this.version,
    required this.name,
    required this.statements,
  });
}

const List<DbMigration> kMigrations = [
  DbMigration(
    version: 1,
    name: '001_initial_schema',
    statements: [
      '''
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      ''',
      '''
      CREATE TABLE IF NOT EXISTS member_labels (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        color TEXT NOT NULL DEFAULT '#10b981',
        description TEXT NOT NULL DEFAULT '',
        is_system INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      ''',
      '''
      CREATE TABLE IF NOT EXISTS members (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        full_name TEXT NOT NULL,
        nickname TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        department TEXT NOT NULL DEFAULT 'Bộ phận Giải pháp Bảo hiểm',
        avatar_id TEXT NOT NULL DEFAULT 'duck-paddle',
        role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('admin', 'member')),
        pin_hash TEXT,
        pin_enabled INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        external_auth_provider TEXT,
        external_auth_subject TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      ''',
      '''
      CREATE INDEX IF NOT EXISTS idx_members_active_role ON members(is_active, role);
      ''',
      '''
      CREATE UNIQUE INDEX IF NOT EXISTS idx_members_external_auth
      ON members(external_auth_provider, external_auth_subject)
      WHERE external_auth_provider IS NOT NULL AND external_auth_subject IS NOT NULL;
      ''',
      '''
      CREATE TABLE IF NOT EXISTS member_label_assignments (
        member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        label_id INTEGER NOT NULL REFERENCES member_labels(id) ON DELETE CASCADE,
        assigned_at TEXT NOT NULL,
        PRIMARY KEY (member_id, label_id)
      );
      ''',
      '''
      CREATE TABLE IF NOT EXISTS sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        token_hash TEXT NOT NULL UNIQUE,
        member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK(role IN ('admin', 'member')),
        ip_address TEXT NOT NULL DEFAULT '',
        user_agent TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        revoked_at TEXT
      );
      ''',
      '''
      CREATE INDEX IF NOT EXISTS idx_sessions_member ON sessions(member_id);
      ''',
      '''
      CREATE TABLE IF NOT EXISTS pin_attempts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        ip_address TEXT NOT NULL DEFAULT '',
        succeeded INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      ''',
      '''
      CREATE INDEX IF NOT EXISTS idx_pin_attempts_lookup
      ON pin_attempts(member_id, ip_address, created_at);
      ''',
      '''
      CREATE TABLE IF NOT EXISTS venues (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        address TEXT NOT NULL DEFAULT '',
        directions TEXT NOT NULL DEFAULT '',
        map_url TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '',
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      ''',
      '''
      CREATE TABLE IF NOT EXISTS recurring_schedules (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        day_of_week INTEGER NOT NULL CHECK(day_of_week BETWEEN 1 AND 7),
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        venue_id INTEGER NOT NULL REFERENCES venues(id),
        max_players INTEGER NOT NULL DEFAULT 12 CHECK(max_players >= 2),
        note TEXT NOT NULL DEFAULT '',
        effective_from TEXT NOT NULL,
        weeks_ahead INTEGER NOT NULL DEFAULT 4 CHECK(weeks_ahead BETWEEN 1 AND 24),
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      ''',
      '''
      CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        recurring_schedule_id INTEGER REFERENCES recurring_schedules(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        event_date TEXT NOT NULL,
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        venue_id INTEGER NOT NULL REFERENCES venues(id),
        max_players INTEGER NOT NULL DEFAULT 12 CHECK(max_players >= 2),
        status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'closed', 'cancelled')),
        admin_note TEXT NOT NULL DEFAULT '',
        is_custom_override INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      ''',
      '''
      CREATE UNIQUE INDEX IF NOT EXISTS idx_events_schedule_date
      ON events(recurring_schedule_id, event_date)
      WHERE recurring_schedule_id IS NOT NULL;
      ''',
      '''
      CREATE INDEX IF NOT EXISTS idx_events_date_status ON events(event_date, status);
      ''',
      '''
      CREATE TABLE IF NOT EXISTS invite_links (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        token TEXT NOT NULL UNIQUE,
        event_id INTEGER REFERENCES events(id) ON DELETE SET NULL,
        title TEXT NOT NULL DEFAULT '',
        created_by_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
        expires_at TEXT NOT NULL,
        revoked_at TEXT,
        uses_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      ''',
      '''
      CREATE TABLE IF NOT EXISTS event_registrations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
        member_id INTEGER REFERENCES members(id) ON DELETE CASCADE,
        guest_name TEXT NOT NULL DEFAULT '',
        guest_name_normalized TEXT NOT NULL DEFAULT '',
        is_guest INTEGER NOT NULL DEFAULT 0,
        note TEXT NOT NULL DEFAULT '',
        registered_by_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
        invite_link_id INTEGER REFERENCES invite_links(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'registered' CHECK(status IN ('registered', 'cancelled')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      ''',
      '''
      CREATE UNIQUE INDEX IF NOT EXISTS idx_reg_event_member_active
      ON event_registrations(event_id, member_id)
      WHERE status = 'registered' AND member_id IS NOT NULL;
      ''',
      '''
      CREATE UNIQUE INDEX IF NOT EXISTS idx_reg_event_guest_active
      ON event_registrations(event_id, guest_name_normalized)
      WHERE status = 'registered' AND is_guest = 1;
      ''',
      '''
      CREATE TABLE IF NOT EXISTS guest_registration_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
        registration_id INTEGER REFERENCES event_registrations(id) ON DELETE SET NULL,
        guest_name TEXT NOT NULL,
        guest_name_normalized TEXT NOT NULL,
        invite_link_id INTEGER REFERENCES invite_links(id) ON DELETE SET NULL,
        note TEXT NOT NULL DEFAULT '',
        promoted_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
        promoted_at TEXT,
        created_at TEXT NOT NULL
      );
      ''',
      '''
      CREATE TABLE IF NOT EXISTS media_files (
        id TEXT PRIMARY KEY,
        storage_name TEXT NOT NULL UNIQUE,
        original_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        purpose TEXT NOT NULL CHECK(purpose IN ('qr', 'receipt')),
        uploaded_by_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL
      );
      ''',
      '''
      CREATE TABLE IF NOT EXISTS transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        type TEXT NOT NULL CHECK(type IN ('fund_income', 'fund_expense', 'personal_expense')),
        amount INTEGER NOT NULL CHECK(amount > 0),
        description TEXT NOT NULL,
        transaction_date TEXT NOT NULL,
        member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
        created_by_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
        status TEXT NOT NULL CHECK(status IN ('confirmed', 'pending', 'rejected', 'self_reported')),
        note TEXT NOT NULL DEFAULT '',
        receipt_file_id TEXT REFERENCES media_files(id) ON DELETE SET NULL,
        reviewed_by_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
        reviewed_at TEXT,
        review_note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      ''',
      '''
      CREATE INDEX IF NOT EXISTS idx_transactions_date_status ON transactions(transaction_date, status);
      ''',
      '''
      CREATE INDEX IF NOT EXISTS idx_transactions_member ON transactions(member_id);
      ''',
      '''
      CREATE TABLE IF NOT EXISTS transaction_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
        action TEXT NOT NULL,
        actor_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
        actor_name TEXT NOT NULL DEFAULT '',
        old_status TEXT NOT NULL DEFAULT '',
        new_status TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      ''',
      '''
      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        actor_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
        actor_name TEXT NOT NULL DEFAULT '',
        action TEXT NOT NULL,
        target_type TEXT NOT NULL DEFAULT '',
        target_id TEXT NOT NULL DEFAULT '',
        details_json TEXT NOT NULL DEFAULT '{}',
        ip_address TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      ''',
      '''
      CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
      ''',
    ],
  ),
  DbMigration(
    version: 2,
    name: '002_add_gender_fields',
    statements: [
      '''
      ALTER TABLE members ADD COLUMN gender TEXT NOT NULL DEFAULT 'male'
      CHECK(gender IN ('male', 'female', 'other'));
      ''',
      '''
      ALTER TABLE event_registrations ADD COLUMN guest_gender TEXT NOT NULL DEFAULT 'male'
      CHECK(guest_gender IN ('male', 'female', 'other'));
      ''',
      '''
      ALTER TABLE guest_registration_logs ADD COLUMN guest_gender TEXT NOT NULL DEFAULT 'male'
      CHECK(guest_gender IN ('male', 'female', 'other'));
      ''',
      '''
      UPDATE members SET gender = 'female'
      WHERE full_name IN ('Trần Thu Hà', 'Phạm Bảo Ngọc', 'Vũ Thảo Linh', 'Ngô Phương Anh', 'Đinh Mai Chi');
      ''',
      '''
      UPDATE event_registrations SET guest_gender = 'female'
      WHERE is_guest = 1 AND guest_name = 'Trịnh Minh Thư';
      ''',
      '''
      UPDATE guest_registration_logs SET guest_gender = 'female'
      WHERE guest_name = 'Trịnh Minh Thư';
      ''',
    ],
  ),
  DbMigration(
    version: 3,
    name: '003_add_birth_year_and_guest_avatar',
    statements: [
      '''
      ALTER TABLE members ADD COLUMN birth_year INTEGER;
      ''',
      '''
      ALTER TABLE event_registrations ADD COLUMN guest_avatar_id TEXT NOT NULL DEFAULT 'pickle-smile';
      ''',
      '''
      ALTER TABLE guest_registration_logs ADD COLUMN guest_avatar_id TEXT NOT NULL DEFAULT 'pickle-smile';
      ''',
      "UPDATE members SET birth_year = 1991 WHERE full_name = 'Nguyễn Minh Quân' AND birth_year IS NULL;",
      "UPDATE members SET birth_year = 1994 WHERE full_name = 'Trần Thu Hà' AND birth_year IS NULL;",
      "UPDATE members SET birth_year = 1993 WHERE full_name = 'Lê Hoàng Nam' AND birth_year IS NULL;",
      "UPDATE members SET birth_year = 1996 WHERE full_name = 'Phạm Bảo Ngọc' AND birth_year IS NULL;",
      "UPDATE members SET birth_year = 1992 WHERE full_name = 'Đỗ Quốc Khánh' AND birth_year IS NULL;",
      "UPDATE members SET birth_year = 1997 WHERE full_name = 'Vũ Thảo Linh' AND birth_year IS NULL;",
      "UPDATE members SET birth_year = 1995 WHERE full_name = 'Bùi Đức Anh' AND birth_year IS NULL;",
      "UPDATE members SET birth_year = 1998 WHERE full_name = 'Ngô Phương Anh' AND birth_year IS NULL;",
      "UPDATE members SET birth_year = 1994 WHERE full_name = 'Hoàng Tuấn Kiệt' AND birth_year IS NULL;",
      "UPDATE members SET birth_year = 1999 WHERE full_name = 'Đinh Mai Chi' AND birth_year IS NULL;",
    ],
  ),
  DbMigration(
    version: 4,
    name: '004_add_fund_collections',
    statements: [
      '''
      CREATE TABLE IF NOT EXISTS fund_collections (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        amount_per_member INTEGER NOT NULL CHECK(amount_per_member > 0),
        due_date TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'closed')),
        created_by_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      ''',
      '''
      CREATE TABLE IF NOT EXISTS fund_collection_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        collection_id INTEGER NOT NULL REFERENCES fund_collections(id) ON DELETE CASCADE,
        member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        amount INTEGER NOT NULL CHECK(amount > 0),
        status TEXT NOT NULL DEFAULT 'unpaid' CHECK(status IN ('unpaid', 'paid')),
        paid_at TEXT,
        confirmed_by_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
        transaction_id INTEGER REFERENCES transactions(id) ON DELETE SET NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        UNIQUE(collection_id, member_id)
      );
      ''',
      '''
      CREATE INDEX IF NOT EXISTS idx_fund_collection_items_member
      ON fund_collection_items(member_id, status);
      ''',
    ],
  ),
  DbMigration(
    version: 5,
    name: '005_club_cover_and_edit_requests',
    statements: [
      '''
      ALTER TABLE members ADD COLUMN can_self_edit INTEGER NOT NULL DEFAULT 0;
      ''',
      '''
      CREATE TABLE IF NOT EXISTS club_assets (
        id TEXT PRIMARY KEY,
        storage_name TEXT NOT NULL UNIQUE,
        original_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        uploaded_by_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL
      );
      ''',
      '''
      CREATE TABLE IF NOT EXISTS profile_edit_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        proposed_full_name TEXT NOT NULL,
        proposed_nickname TEXT NOT NULL DEFAULT '',
        proposed_gender TEXT NOT NULL DEFAULT 'male' CHECK(proposed_gender IN ('male', 'female', 'other')),
        proposed_birth_year INTEGER,
        proposed_department TEXT NOT NULL DEFAULT '',
        proposed_phone TEXT NOT NULL DEFAULT '',
        proposed_email TEXT NOT NULL DEFAULT '',
        proposed_avatar_id TEXT NOT NULL DEFAULT 'duck-paddle',
        reason TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
        reviewed_by_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
        reviewed_at TEXT,
        review_note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      ''',
      '''
      CREATE INDEX IF NOT EXISTS idx_profile_edit_requests_status
      ON profile_edit_requests(status, created_at DESC);
      ''',
    ],
  ),
];
