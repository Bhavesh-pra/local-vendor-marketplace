async function up(db) {
  await db.exec(`
    -- Existing registration did not prove mailbox ownership. Never backfill from users.email.
    ALTER TABLE public.users ADD COLUMN verified_email TEXT;
    CREATE TABLE public.google_link_requests (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
      session_version INTEGER NOT NULL,
      email TEXT NOT NULL,
      google_subject TEXT NOT NULL,
      authoritative BOOLEAN NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '5 minutes'
    );
    CREATE INDEX google_link_expiry ON public.google_link_requests(expires_at);
    ALTER TABLE public.google_link_requests ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.google_link_requests FROM PUBLIC, anon, authenticated;
  `);
}
module.exports = { id: '014_google_linking', up };
