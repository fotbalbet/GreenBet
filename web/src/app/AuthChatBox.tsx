"use client";

import React, { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "../lib/supabaseBrowser";

interface AuthChatBoxProps {
  onAuthChange?: (info: { user: User | null; username: string | null }) => void;
}

export default function AuthChatBox({ onAuthChange }: AuthChatBoxProps) {
  const supabase = getSupabaseBrowserClient();

  const [mode, setMode] = useState<"login" | "register">("register");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [user, setUser] = useState<User | null>(null);
  const [activeUsername, setActiveUsername] = useState<string | null>(null);
  const [editUsername, setEditUsername] = useState("");

  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function loadProfileUsername(currentUser: User | null): Promise<string | null> {
    if (!supabase || !currentUser) return null;

    const { data } = await supabase
      .from("profiles")
      .select("username")
      .eq("id", currentUser.id)
      .maybeSingle();

    if (data?.username) {
      return String(data.username);
    }

    const metaName =
      typeof currentUser.user_metadata?.username === "string"
        ? currentUser.user_metadata.username.trim()
        : "";
    const fallback = metaName || currentUser.email?.split("@")[0] || "Utilizator";

    await supabase
      .from("profiles")
      .upsert({ id: currentUser.id, username: fallback.slice(0, 24) }, { onConflict: "id" });

    return fallback.slice(0, 24);
  }

  useEffect(() => {
    if (!supabase) return;

    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      const u = data.session?.user ?? null;
      setUser(u);
      const uname = await loadProfileUsername(u);
      if (!mounted) return;
      setActiveUsername(uname);
      setEditUsername(uname ?? "");
      onAuthChange?.({ user: u, username: uname });
    });

    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (!mounted) return;
      const u = session?.user ?? null;
      setUser(u);
      const uname = await loadProfileUsername(u);
      if (!mounted) return;
      setActiveUsername(uname);
      setEditUsername(uname ?? "");
      onAuthChange?.({ user: u, username: uname });
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [supabase]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) {
      setErrorMsg("Supabase nu este configurat în browser.");
      return;
    }

    setErrorMsg(null);
    setStatusMsg(null);

    const cleanEmail = email.trim();
    const cleanUsername = username.trim();

    if (mode === "register" && (cleanUsername.length < 2 || cleanUsername.length > 24)) {
      setErrorMsg("Numele de utilizator trebuie să aibă între 2 și 24 de caractere.");
      return;
    }

    if (!cleanEmail || password.length < 6) {
      setErrorMsg("Introdu o adresă de email validă și o parolă de minimum 6 caractere.");
      return;
    }

    setLoading(true);
    try {
      if (mode === "register") {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: { username: cleanUsername },
          },
        });
        if (error) {
          setErrorMsg(error.message);
          return;
        }
        if (data.user && !data.session) {
          setStatusMsg(
            "Cont creat! Verifică emailul pentru confirmare, apoi autentifică-te pentru a scrie pe chat."
          );
        } else if (data.user) {
          const uname = await loadProfileUsername(data.user);
          setActiveUsername(uname);
          setEditUsername(uname ?? cleanUsername);
          setStatusMsg("Cont creat și autentificat.");
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) {
          setErrorMsg(error.message);
          return;
        }
        if (data.user) {
          const uname = await loadProfileUsername(data.user);
          setActiveUsername(uname);
          setEditUsername(uname ?? "");
          setStatusMsg("Autentificat cu succes.");
        }
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleUpdateUsername(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !user) return;
    const clean = editUsername.trim();
    if (clean.length < 2 || clean.length > 24) {
      setErrorMsg("Numele de utilizator trebuie să aibă între 2 și 24 de caractere.");
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({ username: clean })
        .eq("id", user.id);

      if (error) {
        setErrorMsg(error.message);
        return;
      }
      setActiveUsername(clean);
      onAuthChange?.({ user, username: clean });
      setStatusMsg("Numele de utilizator a fost actualizat.");
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    if (!supabase) return;
    setLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await supabase.auth.signOut();
      setActiveUsername(null);
      setEditUsername("");
    } finally {
      setLoading(false);
    }
  }

  if (!supabase) {
    return null;
  }

  if (user) {
    return (
      <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4 text-sm text-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-slate-400">Conectat pe chat ca: </span>
            <strong className="text-emerald-300">{activeUsername || "Utilizator"}</strong>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loading}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
          >
            Deconectare
          </button>
        </div>

        <form onSubmit={handleUpdateUsername} className="mt-3 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={editUsername}
            onChange={(e) => setEditUsername(e.target.value)}
            maxLength={24}
            placeholder="Nume de utilizator"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            Salvează nume
          </button>
        </form>

        {errorMsg && <p className="mt-2 text-xs text-rose-400">{errorMsg}</p>}
        {statusMsg && <p className="mt-2 text-xs text-emerald-300">{statusMsg}</p>}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 text-sm text-slate-100">
      <div className="mb-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setMode("register");
            setErrorMsg(null);
            setStatusMsg(null);
          }}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
            mode === "register"
              ? "bg-emerald-600 text-white"
              : "bg-slate-800 text-slate-300 hover:bg-slate-700"
          }`}
        >
          Creează cont
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("login");
            setErrorMsg(null);
            setStatusMsg(null);
          }}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
            mode === "login"
              ? "bg-emerald-600 text-white"
              : "bg-slate-800 text-slate-300 hover:bg-slate-700"
          }`}
        >
          Autentificare
        </button>
      </div>

      <p className="mb-3 text-xs text-slate-400">
        Autentificarea este necesară doar pentru a scrie pe chat. Meciurile și pronosticurile rămân la fel.
      </p>

      <form onSubmit={handleSubmit} className="space-y-2.5">
        {mode === "register" && (
          <div>
            <label className="mb-1 block text-xs text-slate-300">
              Nume de utilizator (apare pe chat)
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              maxLength={24}
              placeholder="Ex: Andrei99"
              required
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs text-slate-300">Email</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nume@exemplu.com"
            required
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs text-slate-300">Parolă</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 6 caractere"
            required
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
        >
          {loading
            ? "Se procesează..."
            : mode === "register"
              ? "Înregistrează-te"
              : "Intră în cont"}
        </button>
      </form>

      {errorMsg && <p className="mt-2 text-xs text-rose-400">{errorMsg}</p>}
      {statusMsg && <p className="mt-2 text-xs text-emerald-300">{statusMsg}</p>}
    </div>
  );
}
