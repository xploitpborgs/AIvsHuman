import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// Lightweight fetch wrapper: abort after 15s and retry once on failure/timeout.
const fetchWithTimeoutAndRetry = async (url, options, timeoutMs = 15000, retries = 1) => {
  let attempt = 0;

  const run = () =>
    new Promise((resolve, reject) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      fetch(url, { ...options, signal: controller.signal })
        .then((res) => {
          clearTimeout(timer);
          resolve(res);
        })
        .catch((err) => {
          clearTimeout(timer);
          if (attempt < retries) {
            attempt += 1;
            run().then(resolve).catch(reject);
          } else {
            reject(err);
          }
        });
    });

  return run();
};

// ✅ supabase client with timeout + single retry to reduce occasional hangs
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: {
    fetch: (url, options) => fetchWithTimeoutAndRetry(url, options),
  },
});
