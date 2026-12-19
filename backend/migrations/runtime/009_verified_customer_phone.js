async function up(database) {
  await database.run(`
    ALTER TABLE public.users
      ADD COLUMN verified_phone_e164 TEXT,
      ADD COLUMN phone_verified_at TIMESTAMPTZ,
      ADD CONSTRAINT users_verified_phone_check CHECK (
        (verified_phone_e164 IS NULL AND phone_verified_at IS NULL) OR
        (verified_phone_e164 IS NOT NULL AND phone_verified_at IS NOT NULL
          AND verified_phone_e164 ~ '^[+][1-9][0-9]{7,14}$'
          AND role = 'customer')
      )
  `);
  await database.run(`
    CREATE UNIQUE INDEX users_verified_phone_e164_idx
      ON public.users (verified_phone_e164)
      WHERE verified_phone_e164 IS NOT NULL
  `);
}

module.exports = { id: '009_verified_customer_phone', up };
