async function up(db) {
  await db.exec(`
    ALTER TABLE public.users ADD COLUMN google_subject TEXT UNIQUE;
    CREATE TABLE public.google_challenges (
      state_hash TEXT PRIMARY KEY,
      proof_hash TEXT NOT NULL,
      nonce TEXT NOT NULL,
      android BOOLEAN NOT NULL,
      link_user_id INTEGER REFERENCES public.users(user_id) ON DELETE CASCADE,
      ticket_hash TEXT UNIQUE,
      auth_code TEXT,
      expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '10 minutes'
    );
    CREATE INDEX google_challenges_expiry ON public.google_challenges(expires_at);
    ALTER TABLE public.google_challenges ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.google_challenges FROM PUBLIC, anon, authenticated;
  `);
}

module.exports = { id: '013_google_login', up };
