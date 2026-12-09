const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

// Validate required environment variables
if (!process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) {
  throw new Error(
    'Missing Supabase credentials. Please check your .env file.\n' +
    'Required: SUPABASE_URL and SUPABASE_ANON_KEY'
  );
}

// ── Anon client ───────────────────────────────────────────────────────────────
// Used for auth operations (signUp, signInWithPassword, getUser, etc.)
// Subject to RLS — do NOT use for storage writes on behalf of OAuth users.
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY,
  {
    auth: {
      autoRefreshToken: true,
      persistSession: false,
      detectSessionInUrl: false,
    },
  }
);

// ── Service role client ───────────────────────────────────────────────────────
// Bypasses RLS — safe for server-side storage operations where the user is
// already authenticated via our own JWT middleware.
// NEVER expose the service role key to the frontend.
let supabaseAdmin = null;

if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
  supabaseAdmin = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    }
  );
  console.log('✅ Supabase admin (service role) client initialised.');
} else {
  console.warn(
    '⚠️  SUPABASE_SERVICE_ROLE_KEY is not set. ' +
    'Google OAuth users will not be able to upload files. ' +
    'Add it to your .env file: Settings > API > service_role key.'
  );
}

// Reject a promise that takes too long, so a request can never hang forever
// (e.g. paused project, dead SMTP provider, network stall).
function withTimeout(promise, ms = 20000, label = 'Supabase request') {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`${label} timed out after ${ms / 1000}s`);
      err.code = 'ETIMEOUT';
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Real connectivity test — getSession() with persistSession:false never touches
// the network, so it always "succeeds" even when the project is paused.
async function testConnection() {
  try {
    const r = await withTimeout(
      fetch(`${process.env.SUPABASE_URL}/auth/v1/health`, {
        headers: { apikey: process.env.SUPABASE_ANON_KEY },
      }),
      10000,
      'Supabase health check'
    );
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !type.includes('json')) {
      throw new Error(`HTTP ${r.status} (${type || 'no content-type'}) — is the project paused?`);
    }
    console.log('✅ Supabase connection successful!');
    return true;
  } catch (error) {
    console.error('❌ Supabase connection failed:', error.message);
    return false;
  }
}

module.exports = { supabase, supabaseAdmin, testConnection, withTimeout };
