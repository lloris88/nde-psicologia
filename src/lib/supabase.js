import { createClient } from "@supabase/supabase-js";

// URL e chave PÚBLICA (anon/publishable). Vêm de variáveis de ambiente no build
// (.env.local no computador; segredos do GitHub Actions na publicação).
// A chave service_role NUNCA deve aparecer aqui.
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
if(!url || !key) console.error("Faltam VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.");

export const sb = createClient(url, key, { auth: { persistSession: true, storageKey: "conferencia-provas-admin" } });

// E-mail fixo da conta de administrador (a senha só existe no Supabase Auth).
export const ADMIN_EMAIL = "admin@conferencia.local";
