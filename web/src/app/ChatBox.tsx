"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "../lib/supabaseBrowser";
import AuthChatBox from "./AuthChatBox";

interface ChatMessageRow {
  id: number;
  user_id: string;
  username: string;
  body: string;
  created_at: string;
}

const ADMIN_UID = "808dd8dc-56b7-4db0-83ba-40738db74ab4";

function formatMessageTimeRo(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("ro-RO", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function ChatBox() {
  const supabase = useMemo(() => getSupabaseBrowserClient(), []);

  const [messages, setMessages] = useState<ChatMessageRow[]>([]);
  const [loadingMessages, setLoadingMessages] = useState<boolean>(true);
  const [messageText, setMessageText] = useState<string>("");
  const [sending, setSending] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [activeUsername, setActiveUsername] = useState<string | null>(null);
  const [showAuthPanel, setShowAuthPanel] = useState<boolean>(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!supabase) {
      setLoadingMessages(false);
      return;
    }

    let mounted = true;

    async function loadInitialMessages() {
      if (!supabase) return;
      setLoadingMessages(true);
      const { data, error } = await supabase
        .from("chat_messages")
        .select("id, user_id, username, body, created_at")
        .order("created_at", { ascending: false })
        .limit(80);

      if (!mounted) return;
      if (error) {
        setErrorMsg(error.message);
      } else if (Array.isArray(data)) {
        setMessages([...data].reverse() as ChatMessageRow[]);
      }
      setLoadingMessages(false);
    }

    loadInitialMessages();

    const channel = supabase
      .channel("greenbet-public-chat")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "chat_messages" },
        (payload) => {
          const row = payload.new as ChatMessageRow;
          if (!row || !row.id) return;
          setMessages((prev) => {
            if (prev.some((m) => m.id === row.id)) return prev;
            return [...prev, row].slice(-120);
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "chat_messages" },
        (payload) => {
          const deletedId = Number((payload.old as { id?: number })?.id);
          if (!Number.isFinite(deletedId)) return;
          setMessages((prev) => prev.filter((m) => m.id !== deletedId));
        }
      )
      .subscribe();

    return () => {
      mounted = false;
      supabase.removeChannel(channel);
    };
  }, [supabase]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;

    if (!authUser) {
      setShowAuthPanel(true);
      setErrorMsg("Autentifică-te sau creează un cont cu nume de utilizator ca să poți scrie.");
      return;
    }

    const cleanBody = messageText.trim();
    if (!cleanBody) return;
    if (cleanBody.length > 500) {
      setErrorMsg("Mesajul poate avea maximum 500 de caractere.");
      return;
    }

    let senderUsername = activeUsername?.trim() || "";
    if (!senderUsername) {
      const { data: prof } = await supabase
        .from("profiles")
        .select("username")
        .eq("id", authUser.id)
        .maybeSingle();
      senderUsername =
        typeof prof?.username === "string" && prof.username.trim()
          ? prof.username.trim()
          : (authUser.user_metadata?.username as string | undefined)?.trim() ||
            authUser.email?.split("@")[0] ||
            "Utilizator";
      setActiveUsername(senderUsername);
    }

    setSending(true);
    setErrorMsg(null);
    try {
      const { data, error } = await supabase
        .from("chat_messages")
        .insert({
          user_id: authUser.id,
          username: senderUsername,
          body: cleanBody,
        })
        .select("id, user_id, username, body, created_at")
        .single();

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      if (data) {
        const inserted = data as ChatMessageRow;
        setMessages((prev) =>
          prev.some((m) => m.id === inserted.id) ? prev : [...prev, inserted].slice(-120)
        );
      }
      setMessageText("");
    } finally {
      setSending(false);
    }
  }

  async function handleDeleteMessage(msgId: number) {
    if (!supabase || !authUser) return;
    setErrorMsg(null);
    const { error } = await supabase.from("chat_messages").delete().eq("id", msgId);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setMessages((prev) => prev.filter((m) => m.id !== msgId));
  }

  if (!supabase) {
    return null;
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-[#0c1220] p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-emerald-400">
            Comunitate GreenBet
          </div>
          <h2 className="text-lg font-extrabold text-white">Chat live</h2>
        </div>

        <div className="flex items-center gap-2">
          {authUser ? (
            <span className="rounded-lg border border-emerald-500/30 bg-emerald-950/40 px-3 py-1.5 text-xs font-bold text-emerald-300">
              {activeUsername || "Utilizator"}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setShowAuthPanel((prev) => !prev)}
              className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/25"
            >
              {showAuthPanel ? "Ascunde autentificarea" : "Cont / Autentificare chat"}
            </button>
          )}
        </div>
      </div>

      {(!authUser && showAuthPanel) && (
        <div className="mb-4">
          <AuthChatBox
            onAuthChange={({ user, username }) => {
              setAuthUser(user);
              setActiveUsername(username);
              if (user) {
                setShowAuthPanel(false);
                setErrorMsg(null);
              }
            }}
          />
        </div>
      )}

      {authUser && showAuthPanel && (
        <div className="mb-4">
          <AuthChatBox
            onAuthChange={({ user, username }) => {
              setAuthUser(user);
              setActiveUsername(username);
            }}
          />
        </div>
      )}

      <div className="max-h-80 space-y-2 overflow-y-auto rounded-xl border border-slate-800 bg-[#080d17] p-3.5">
        {loadingMessages ? (
          <p className="text-xs text-slate-400">Se încarcă mesajele...</p>
        ) : messages.length === 0 ? (
          <p className="text-xs text-slate-400">
            Nu există încă mesaje. Fii primul care începe discuția!
          </p>
        ) : (
          messages.map((msg) => {
            const canDelete =
              authUser && (authUser.id === msg.user_id || authUser.id === ADMIN_UID);
            return (
              <div
                key={msg.id}
                className="rounded-xl border border-slate-800/80 bg-[#0c1220] px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-emerald-300">{msg.username}</span>
                    {msg.user_id === ADMIN_UID && (
                      <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                        Admin
                      </span>
                    )}
                    <span className="text-[11px] text-slate-500">
                      {formatMessageTimeRo(msg.created_at)}
                    </span>
                  </div>

                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => handleDeleteMessage(msg.id)}
                      className="text-[11px] text-slate-400 hover:text-rose-300"
                    >
                      Șterge
                    </button>
                  )}
                </div>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-100">
                  {msg.body}
                </p>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={handleSendMessage} className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={messageText}
          onChange={(e) => setMessageText(e.target.value)}
          maxLength={500}
          placeholder={
            authUser
              ? `Scrie ca ${activeUsername || "Utilizator"}...`
              : "Autentifică-te sau fă-ți cont ca să scrii pe chat..."
          }
          className="flex-1 rounded-xl border border-slate-700 bg-[#070b12] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
        />

        {authUser ? (
          <button
            type="submit"
            disabled={sending || !messageText.trim()}
            className="rounded-xl border border-emerald-400 bg-emerald-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50 sm:text-sm"
          >
            {sending ? "Se trimite..." : "Trimite"}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowAuthPanel(true)}
            className="rounded-xl border border-emerald-400 bg-emerald-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400 sm:text-sm"
          >
            Intră în cont / Înregistrează-te
          </button>
        )}
      </form>

      {errorMsg && <p className="mt-2 text-xs text-rose-400">{errorMsg}</p>}
    </section>
  );
}
