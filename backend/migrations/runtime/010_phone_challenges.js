async function up(db) {
  await db.exec(`
    CREATE TABLE public.phone_challenges (
      user_id INTEGER REFERENCES public.users(user_id) ON DELETE CASCADE,
      purpose TEXT CHECK (purpose IN ('login','link')),
      challenge_id UUID NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      verification_sid TEXT,
      attempts INTEGER NOT NULL DEFAULT 0,
      issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, purpose)
    );
    ALTER TABLE public.phone_challenges ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.phone_challenges FROM PUBLIC, anon, authenticated;
  `);
}
module.exports = { id: '010_phone_challenges', up };
